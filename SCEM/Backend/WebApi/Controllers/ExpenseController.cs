#pragma warning disable CS1591

using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

using Core.Contracts;
using Core.Entities;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

using WebApi.DTOs;

namespace WebApi.Controllers;

[Authorize(Policy = "NormalUser")]
[ApiController]
[Route("[controller]")]
public class ExpenseController : ControllerBase
{
    private readonly IUnitOfWork _uow;

    public ExpenseController(IUnitOfWork uow)
    {
        _uow = uow;
    }

    // =========================================
    // ENTITY -> DTO
    // =========================================

    private static ExpenseDto ToDto(Expense expense)
    {
        var vehicle = expense.Vehicle;
        var user = expense.PaidBy;
        var trip = expense.Trip;

        return new ExpenseDto(
            expense.Id,
            expense.Category,
            expense.Amount,
            expense.Date.ToString("yyyy-MM-dd"),
            user is null
                ? ""
                : $"{user.FirstName} {user.LastName}".Trim(),
            vehicle is null
                ? ""
                : $"{vehicle.Brand} {vehicle.Model}".Trim(),
            vehicle?.LicensePlate ?? "",
            expense.TripId,
            trip is null
                ? ""
                : $"{trip.StartLocation} → {trip.Destination}",
            expense.Notes ?? "",
            expense.PaidById
        );
    }

    // =========================================
    // CURRENT KEYCLOAK USER
    // =========================================

    private async Task<Core.Entities.User?>
        FindCurrentUserAsync()
    {
        var keycloakId =
            User.FindFirst("sub")?.Value
            ?? User.FindFirst(
                ClaimTypes.NameIdentifier
            )?.Value;

        if (string.IsNullOrWhiteSpace(keycloakId))
        {
            return null;
        }

        var username = $"keycloak:{keycloakId}";

        var users =
            await _uow.UserRepository.GetNoTrackingAsync(
                user => user.Username == username
            );

        return users.FirstOrDefault();
    }

    // =========================================
    // GEMEINSAME FAHRZEUGE DER EIGENEN GRUPPEN
    // =========================================

    private async Task<List<int>> GetSharedVehicleIdsAsync(int userId)
    {
        var groups = await _uow.GroupRepository.GetNoTrackingAsync(
            group => group.OwnerId == userId
                || group.UserGroups.Any(membership => membership.UserId == userId),
            null,
            nameof(Group.Vehicles)
        );

        return groups
            .SelectMany(group => group.Vehicles)
            .Select(vehicle => vehicle.Id)
            .Distinct()
            .ToList();
    }

    // =========================================
    // ZULÄSSIGE ZAHLER EINES FAHRZEUGS
    // =========================================

    private async Task<List<int>> GetAllowedPayerIdsAsync(
        int currentUserId, int vehicleId)
    {
        var groups = await _uow.GroupRepository.GetNoTrackingAsync(
            group => (group.OwnerId == currentUserId
                || group.UserGroups.Any(m => m.UserId == currentUserId))
                && group.Vehicles.Any(v => v.Id == vehicleId),
            null,
            nameof(Group.UserGroups)
        );

        var payerIds = new HashSet<int> { currentUserId };

        foreach (var group in groups)
        {
            payerIds.Add(group.OwnerId);

            foreach (var membership in group.UserGroups)
                payerIds.Add(membership.UserId);
        }

        return payerIds.ToList();
    }

    // GET /Expense/payers?licensePlate=...
    [HttpGet("payers")]
    public async Task<IActionResult> GetPayersAsync(
        [FromQuery] string licensePlate)
    {
        if (string.IsNullOrWhiteSpace(licensePlate))
            return BadRequest("Vehicle is required.");

        var currentUser = await FindCurrentUserAsync();

        if (currentUser is null)
            return Conflict("Current user was not found in the database.");

        var vehicles = await _uow.VehicleRepository.GetAsync();
        var vehicle = vehicles.FirstOrDefault(v => string.Equals(
            v.LicensePlate, licensePlate.Trim(),
            StringComparison.OrdinalIgnoreCase));

        if (vehicle is null)
            return NotFound("Vehicle not found.");

        var payerIds = await GetAllowedPayerIdsAsync(
            currentUser.Id, vehicle.Id);

        var users = await _uow.UserRepository.GetNoTrackingAsync(
            user => payerIds.Contains(user.Id));

        return Ok(users.Select(user => new
        {
            id = user.Id,
            name = $"{user.FirstName} {user.LastName}".Trim()
        }).OrderBy(user => user.name).ThenBy(user => user.id).ToList());
    }

    // =========================================
    // VALIDATION
    // =========================================

    private static string? Validate(
        ExpenseInputDto input
    )
    {
        if (string.IsNullOrWhiteSpace(input.LicensePlate))
            return "Vehicle is required.";

        if (string.IsNullOrWhiteSpace(input.Category))
            return "Category is required.";

        if (input.Category.Trim().Length > 128)
            return "Category is too long.";

        if (input.Amount <= 0)
            return "Amount must be greater than zero.";

        if (input.Notes?.Length > 1024)
            return "Notes are too long.";

        if (!DateTime.TryParseExact(
            input.Date,
            "yyyy-MM-dd",
            CultureInfo.InvariantCulture,
            DateTimeStyles.None,
            out _
        ))
        {
            return "Date must use yyyy-MM-dd.";
        }

        if (input.TripId is <= 0)
            return "Invalid trip ID.";

        return null;
    }

    // =========================================
    // GET /Expense
    // =========================================

    [HttpGet]
    public async Task<ActionResult<IEnumerable<ExpenseDto>>>
        GetAllAsync()
    {
        var currentUser =
            await FindCurrentUserAsync();

        if (currentUser is null)
        {
            return Ok(new List<ExpenseDto>());
        }

        // Eigene Ausgaben und Ausgaben gemeinsamer Gruppenfahrzeuge anzeigen.
        var sharedVehicleIds = await GetSharedVehicleIdsAsync(currentUser.Id);

        var expenses =
            await _uow.ExpenseRepository.GetNoTrackingAsync(
                expense => expense.PaidById == currentUser.Id
                    || sharedVehicleIds.Contains(expense.VehicleId),
                query => query.OrderByDescending(
                    expense => expense.Date
                ),
                nameof(Expense.Vehicle),
                nameof(Expense.PaidBy),
                nameof(Expense.Trip)
            );

        return Ok(expenses.Select(ToDto).ToList());
    }

    // =========================================
    // GET /Expense/{id}
    // =========================================

    [HttpGet("{id:int}", Name = "GetExpenseById")]
    public async Task<ActionResult<ExpenseDto>>
        GetByIdAsync(int id)
    {
        var currentUser =
            await FindCurrentUserAsync();

        if (currentUser is null)
            return NotFound();

        var expense =
            await _uow.ExpenseRepository.GetByIdAsync(
                id,
                nameof(Expense.Vehicle),
                nameof(Expense.PaidBy),
                nameof(Expense.Trip)
            );

        if (expense is null)
        {
            return NotFound();
        }

        // Die zahlende Person oder Mitglieder ihrer gemeinsamen
        // Fahrzeuggruppen dürfen die Ausgabe ansehen.
        if (expense.PaidById != currentUser.Id)
        {
            var sharedVehicleIds = await GetSharedVehicleIdsAsync(currentUser.Id);

            if (!sharedVehicleIds.Contains(expense.VehicleId))
            {
                return NotFound();
            }
        }

        return Ok(ToDto(expense));
    }

    // =========================================
    // POST /Expense
    // =========================================

    [HttpPost]
    public async Task<ActionResult<ExpenseDto>>
        CreateAsync([FromBody] ExpenseInputDto input)
    {
        var validationError = Validate(input);

        if (validationError is not null)
            return BadRequest(validationError);

        var currentUser =
            await FindCurrentUserAsync();

        if (currentUser is null)
        {
            return Conflict(
                "Current user was not found in the database."
            );
        }

        var vehicles =
            await _uow.VehicleRepository.GetAsync();

        var vehicle = vehicles.FirstOrDefault(
            v => string.Equals(
                v.LicensePlate,
                input.LicensePlate.Trim(),
                StringComparison.OrdinalIgnoreCase
            )
        );

        if (vehicle is null)
            return NotFound("Vehicle not found.");

        // Ohne Zahler-ID bleiben bestehende POST-Aufrufe kompatibel.
        var payerId = input.PaidById ?? currentUser.Id;
        var allowedPayerIds = await GetAllowedPayerIdsAsync(
            currentUser.Id, vehicle.Id);

        if (!allowedPayerIds.Contains(payerId))
            return StatusCode(403, "Selected payer is not allowed for this vehicle.");

        var payer = await _uow.UserRepository.GetByIdAsync(payerId);
        if (payer is null)
            return BadRequest("Selected payer was not found.");

        Trip? trip = null;

        if (input.TripId.HasValue)
        {
            trip = await _uow.TripRepository.GetByIdAsync(
                input.TripId.Value
            );

            if (
                trip is null ||
                trip.DriverId != currentUser.Id ||
                trip.VehicleId != vehicle.Id
            )
            {
                return BadRequest(
                    "Trip not found or does not match the vehicle."
                );
            }
        }

        DateTime.TryParseExact(
            input.Date,
            "yyyy-MM-dd",
            CultureInfo.InvariantCulture,
            DateTimeStyles.None,
            out var expenseDate
        );

        using var transaction =
            _uow.BeginTransaction();

        var expense = new Expense
        {
            Category = input.Category.Trim(),
            Amount = input.Amount,
            Date = expenseDate,
            PaidById = payerId,
            VehicleId = vehicle.Id,
            TripId = trip?.Id,
            Notes = input.Notes?.Trim()
        };

        await _uow.ExpenseRepository.AddAsync(expense);

        await transaction.CommitTransactionAsync();

        var created =
            await _uow.ExpenseRepository.GetByIdAsync(
                expense.Id,
                nameof(Expense.Vehicle),
                nameof(Expense.PaidBy),
                nameof(Expense.Trip)
            );

        return CreatedAtRoute(
            "GetExpenseById",
            new { id = expense.Id },
            ToDto(created!)
        );
    }

    // =========================================
    // PUT /Expense/{id}
    // =========================================

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateAsync(
        int id,
        [FromBody] ExpenseInputDto input
    )
    {
        var validationError = Validate(input);

        if (validationError is not null)
            return BadRequest(validationError);

        var currentUser =
            await FindCurrentUserAsync();

        if (currentUser is null)
            return NotFound();

        var expense =
            await _uow.ExpenseRepository.GetByIdAsync(id);

        if (
            expense is null ||
            expense.PaidById != currentUser.Id
        )
        {
            return NotFound();
        }

        var vehicles =
            await _uow.VehicleRepository.GetAsync();

        var vehicle = vehicles.FirstOrDefault(
            v => string.Equals(
                v.LicensePlate,
                input.LicensePlate.Trim(),
                StringComparison.OrdinalIgnoreCase
            )
        );

        if (vehicle is null)
            return NotFound("Vehicle not found.");

        Trip? trip = null;

        if (input.TripId.HasValue)
        {
            trip = await _uow.TripRepository.GetByIdAsync(
                input.TripId.Value
            );

            if (
                trip is null ||
                trip.DriverId != currentUser.Id ||
                trip.VehicleId != vehicle.Id
            )
            {
                return BadRequest(
                    "Trip not found or does not match the vehicle."
                );
            }
        }

        DateTime.TryParseExact(
            input.Date,
            "yyyy-MM-dd",
            CultureInfo.InvariantCulture,
            DateTimeStyles.None,
            out var expenseDate
        );

        using var transaction =
            _uow.BeginTransaction();

        expense.Category = input.Category.Trim();
        expense.Amount = input.Amount;
        expense.Date = expenseDate;
        expense.VehicleId = vehicle.Id;
        expense.TripId = trip?.Id;
        expense.Notes = input.Notes?.Trim();

        await transaction.CommitTransactionAsync();

        return NoContent();
    }

    // =========================================
    // DELETE /Expense/{id}
    // =========================================

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteAsync(int id)
    {
        var currentUser =
            await FindCurrentUserAsync();

        if (currentUser is null)
            return NotFound();

        var expense =
            await _uow.ExpenseRepository.GetByIdAsync(
                id,
                nameof(Expense.Shares)
            );

        if (
            expense is null ||
            expense.PaidById != currentUser.Id
        )
        {
            return NotFound();
        }

        // Bereits aufgeteilte Kosten werden
        // nicht gelöscht, damit keine
        // Schuldeninformationen verloren gehen.

        if (expense.Shares.Any())
        {
            return Conflict(
                "This expense has existing shares and cannot be deleted."
            );
        }

        using var transaction =
            _uow.BeginTransaction();

        _uow.ExpenseRepository.Remove(expense);

        await transaction.CommitTransactionAsync();

        return NoContent();
    }
}

