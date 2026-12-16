#pragma warning disable CS1591

using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Core.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Persistence;

namespace WebApi.Controllers;

[Authorize(Policy = "NormalUser")]
[ApiController]
[Route("Expense/{expenseId:int}/split")]
public class ExpenseSplitController : ControllerBase
{
    private readonly ApplicationDbContext _db;

    public ExpenseSplitController(ApplicationDbContext db)
    {
        _db = db;
    }

    public record MemberDto(int Id, string Name);
    public record GroupOptionDto(int Id, string Name, List<MemberDto> Members);
    public record OptionsDto(
        int ExpenseId, decimal Amount, int PayerId, bool HasExistingShares,
        List<GroupOptionDto> Groups);

    public record ParticipantInput(int UserId, decimal? Amount = null);
    public record SplitInput(int GroupId, string Mode, List<ParticipantInput>? Participants);
    public record AllocationDto(int UserId, decimal Amount, bool IsPayer);
    public record SplitResultDto(int ExpenseId, int GroupId,
        decimal TotalAmount, List<AllocationDto> Allocations, int CreatedDebts);

    private async Task<int?> CurrentUserIdAsync()
    {
        var subject = User.FindFirst("sub")?.Value
            ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;

        if (string.IsNullOrWhiteSpace(subject))
            return null;

        var username = $"keycloak:{subject}";
        return await _db.Set<Core.Entities.User>()
            .AsNoTracking()
            .Where(u => u.Username == username)
            .Select(u => (int?)u.Id)
            .FirstOrDefaultAsync();
    }

    private IQueryable<Group> EligibleGroups(int payerId, int vehicleId)
    {
        return _db.Set<Group>().AsNoTracking()
            .Where(g => (g.OwnerId == payerId ||
                g.UserGroups.Any(m => m.UserId == payerId)) &&
                g.Vehicles.Any(v => v.Id == vehicleId));
    }

    private static HashSet<int> MemberIds(Group group)
    {
        return group.UserGroups.Select(m => m.UserId)
            .Append(group.OwnerId).ToHashSet();
    }

    // Only the payer can open the split form.
    [HttpGet]
    public async Task<ActionResult<OptionsDto>> GetOptions(int expenseId)
    {
        var userId = await CurrentUserIdAsync();
        if (!userId.HasValue)
            return Unauthorized();

        var expense = await _db.Set<Expense>().AsNoTracking()
            .FirstOrDefaultAsync(e => e.Id == expenseId && e.PaidById == userId.Value);

        if (expense == null)
            return NotFound();

        var hasShares = await _db.Set<ExpenseShare>()
            .AnyAsync(s => s.ExpenseId == expenseId);

        var groups = await EligibleGroups(userId.Value, expense.VehicleId)
            .Include(g => g.UserGroups)
            .OrderBy(g => g.Name).ThenBy(g => g.Id)
            .ToListAsync();

        var ids = groups.SelectMany(g => MemberIds(g)).Distinct().ToList();
        var users = await _db.Set<Core.Entities.User>().AsNoTracking()
            .Where(u => ids.Contains(u.Id))
            .ToListAsync();

        var options = groups.Select(g =>
        {
            var members = MemberIds(g);
            return new GroupOptionDto(g.Id, g.Name, users
                .Where(u => members.Contains(u.Id))
                .OrderBy(u => u.Id)
                .Select(u => new MemberDto(u.Id,
                    $"{u.FirstName} {u.LastName}".Trim()))
                .ToList());
        }).ToList();

        return Ok(new OptionsDto(expense.Id, expense.Amount, userId.Value,
            hasShares, options));
    }

    // Save all repayment obligations together, or none.
    [HttpPost]
    public async Task<ActionResult<SplitResultDto>> Split(
        int expenseId, [FromBody] SplitInput input)
    {
        var userId = await CurrentUserIdAsync();
        if (!userId.HasValue)
            return Unauthorized();

        var mode = input.Mode?.Trim().ToLowerInvariant();
        if (mode != "equal" && mode != "custom")
            return BadRequest("Mode must be equal or custom.");

        var participants = input.Participants;
        if (participants == null || participants.Count < 2 ||
            participants.Any(p => p == null || p.UserId <= 0))
            return BadRequest("Select at least two valid participants.");

        var ids = participants.Select(p => p.UserId).OrderBy(id => id).ToList();
        if (ids.Distinct().Count() != ids.Count)
            return BadRequest("Participants must be unique.");

        if (!ids.Contains(userId.Value))
            return BadRequest("The payer must be included in the split.");

        // SQLite transaction: the existing-share check and insert belong together.
        await using var transaction = await _db.Database.BeginTransactionAsync();

        var expense = await _db.Set<Expense>().AsNoTracking()
            .FirstOrDefaultAsync(e => e.Id == expenseId && e.PaidById == userId.Value);

        if (expense == null)
            return NotFound();

        var group = await EligibleGroups(userId.Value, expense.VehicleId)
            .Include(g => g.UserGroups)
            .FirstOrDefaultAsync(g => g.Id == input.GroupId);

        if (group == null)
            return NotFound();

        var allowedIds = MemberIds(group);
        if (ids.Any(id => !allowedIds.Contains(id)))
            return Forbid();

        if (await _db.Set<ExpenseShare>().AnyAsync(s => s.ExpenseId == expenseId))
            return Conflict("This expense already has shares. Existing debts are not replaced.");

        if (expense.Amount <= 0m || expense.Amount > 1000000m ||
            decimal.Round(expense.Amount, 2) != expense.Amount)
            return BadRequest("Expense amount must be positive, at most 1000000 EUR and use whole cents.");

        var allocations = new List<AllocationDto>();

        if (mode == "equal")
        {
            // Work in cents. The lowest user IDs receive any remainder cents.
            var totalCents = decimal.ToInt64(expense.Amount * 100m);
            if (totalCents < ids.Count)
                return BadRequest("The expense is too small for this many participants.");

            var baseCents = totalCents / ids.Count;
            var remainder = totalCents % ids.Count;

            for (var i = 0; i < ids.Count; i++)
            {
                var cents = baseCents + (i < remainder ? 1L : 0L);
                allocations.Add(new AllocationDto(ids[i], cents / 100m,
                    ids[i] == userId.Value));
            }
        }
        else
        {
            foreach (var p in participants.OrderBy(p => p.UserId))
            {
                if (!p.Amount.HasValue || p.Amount.Value <= 0m ||
                    p.Amount.Value > expense.Amount ||
                    decimal.Round(p.Amount.Value, 2) != p.Amount.Value)
                    return BadRequest("Each custom share must be positive and use whole cents.");

                allocations.Add(new AllocationDto(p.UserId, p.Amount.Value,
                    p.UserId == userId.Value));
            }

            if (allocations.Sum(a => a.Amount) != expense.Amount)
                return BadRequest("Custom shares must add up to the full expense amount.");
        }

        // The payer's own cost is not a debt. It is the remaining part of the expense.
        var shares = allocations.Where(a => !a.IsPayer)
            .Select(a => new ExpenseShare
            {
                ExpenseId = expense.Id,
                UserId = a.UserId,
                GroupId = group.Id,
                Amount = a.Amount,
                IsPaid = false,
                PaidAt = null
            }).ToList();

        _db.Set<ExpenseShare>().AddRange(shares);
        await _db.SaveChangesAsync();
        await transaction.CommitAsync();

        return Ok(new SplitResultDto(expense.Id, group.Id, expense.Amount,
            allocations, shares.Count));
    }
}
