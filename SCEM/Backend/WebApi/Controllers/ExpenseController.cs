#pragma warning disable CS1591

using System;
using System.Collections.Generic;
using System.Globalization;
using System.ComponentModel.DataAnnotations;
using System.IO;
using System.Text.Json;
using System.Threading;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

using Core.Contracts;
using Core.Entities;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

using WebApi.DTOs;
using Tesseract;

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

        if (decimal.Round(input.Amount, 2) != input.Amount)
            return "Amount can have a maximum of two decimal places.";

        if (input.Notes?.Length > 1024)
            return "Notes are too long.";

        if (!DateTime.TryParseExact(
            input.Date,
            "yyyy-MM-dd",
            CultureInfo.InvariantCulture,
            DateTimeStyles.None,
            out var parsedDate
        ))
        {
            return "Date must use yyyy-MM-dd.";
        }

        if (parsedDate.Date > DateTime.Today)
            return "Expense date cannot be in the future.";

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

    // Receipt access uses the same visibility rules as the expense itself.
    private async Task<ExpenseReceipt?> GetVisibleReceiptAsync(int id)
    {
        var currentUser = await FindCurrentUserAsync();
        if (currentUser is null) return null;

        var expense = await _uow.ExpenseRepository.GetByIdAsync(id);
        if (expense is null) return null;

        if (expense.PaidById != currentUser.Id)
        {
            var sharedVehicleIds = await GetSharedVehicleIdsAsync(currentUser.Id);
            if (!sharedVehicleIds.Contains(expense.VehicleId)) return null;
        }

        var withReceipt = await _uow.ExpenseRepository.GetByIdAsync(
            id, nameof(Expense.Receipt));

        return withReceipt?.Receipt;
    }

    [HttpGet("{id:int}/receipt/info")]
    public async Task<IActionResult> GetReceiptInfoAsync(int id)
    {
        var receipt = await GetVisibleReceiptAsync(id);
        if (receipt is null) return NotFound();

        Response.Headers["Cache-Control"] = "no-store";
        return Ok(new
        {
            merchant = receipt.Merchant,
            contentType = receipt.ContentType,
            createdAt = receipt.CreatedAt
        });
    }

    [HttpGet("{id:int}/receipt")]
    public async Task<IActionResult> GetReceiptImageAsync(int id)
    {
        var receipt = await GetVisibleReceiptAsync(id);
        if (receipt is null) return NotFound();

        Response.Headers["Cache-Control"] = "no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(receipt.Image, receipt.ContentType);
    }

    // =========================================
    // POST /Expense
    // =========================================

    [HttpPost]
    public Task<ActionResult<ExpenseDto>>
        CreateAsync([FromBody] ExpenseInputDto input)
    {
        return CreateExpenseAsync(input, null);
    }

    private const int MaxReceiptBytes = 10 * 1024 * 1024;

    public sealed class CreateReceiptExpenseForm
    {
        [Required]
        public string? LicensePlate { get; set; }

        [Required]
        public string? Category { get; set; }

        // Text input avoids locale-dependent multipart decimal conversion.
        [Required]
        public string? Amount { get; set; }

        [Required]
        public string? Date { get; set; }

        public int? PaidById { get; set; }
        public int? TripId { get; set; }
        public string? Notes { get; set; }
        public string? Merchant { get; set; }

        [Required]
        public IFormFile? File { get; set; }
    }

    // POST /Expense/with-receipt
    [HttpPost("with-receipt")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxReceiptBytes + 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxReceiptBytes + 1024 * 1024)]
    public async Task<ActionResult<ExpenseDto>> CreateWithReceiptAsync(
        [FromForm] CreateReceiptExpenseForm form,
        CancellationToken cancellationToken)
    {
        if (!decimal.TryParse(
                form.Amount?.Trim(),
                NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint,
                CultureInfo.InvariantCulture,
                out var amount))
        {
            return BadRequest(new { message = "Amount must be a decimal number, for example 39.98." });
        }

        // Map the individual multipart fields to the existing expense DTO.
        // Reuse its JSON contract without requiring an embedded JSON form field.
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        ExpenseInputDto? input;
        try
        {
            input = JsonSerializer.SerializeToElement(new
            {
                licensePlate = form.LicensePlate,
                category = form.Category,
                amount,
                date = form.Date,
                paidById = form.PaidById,
                tripId = form.TripId,
                notes = form.Notes
            }, options).Deserialize<ExpenseInputDto>(options);
        }
        catch (JsonException)
        {
            return BadRequest(new { message = "Invalid expense data." });
        }

        if (input is null)
            return BadRequest(new { message = "Valid expense data is required." });

        if (!TryValidateModel(input))
            return ValidationProblem(ModelState);

        var validationError = Validate(input);
        if (validationError is not null)
            return BadRequest(new { message = validationError });

        if (form.Merchant?.Trim().Length > 120)
            return BadRequest(new { message = "Merchant must not exceed 120 characters." });

        var file = form.File;
        if (file is null || file.Length == 0 || file.Length > MaxReceiptBytes)
            return BadRequest(new { message = "Select a receipt image of up to 10 MB." });

        await using var memory = new MemoryStream((int)file.Length);
        await file.CopyToAsync(memory, cancellationToken);
        var bytes = memory.ToArray();

        if (!ReceiptController.TryReadImageSize(bytes, out var width, out var height) ||
            width > 10000 || height > 10000 || (long)width * height > 20_000_000)
        {
            return BadRequest(new { message = "Upload a valid JPEG or PNG receipt (max. 20 megapixels)." });
        }

        try
        {
            // Validate that the actual image can be decoded.
            using var image = Pix.LoadFromMemory(bytes);
        }
        catch (Exception ex) when (ex is IOException or ArgumentException or TesseractException)
        {
            return BadRequest(new { message = "The receipt image could not be decoded." });
        }
        catch (Exception ex) when (ex is DllNotFoundException or BadImageFormatException or TypeInitializationException)
        {
            return StatusCode(503, new { message = "The local image decoder is unavailable." });
        }

        var contentType = bytes[0] == 137 ? "image/png" : "image/jpeg";
        var receipt = new ExpenseReceipt
        {
            Image = bytes,
            ContentType = contentType,
            Merchant = string.IsNullOrWhiteSpace(form.Merchant) ? null : form.Merchant.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        // Create the expense and dependent receipt in one transaction.
        return await CreateExpenseAsync(input, receipt);
    }

    private async Task<ActionResult<ExpenseDto>> CreateExpenseAsync(
        ExpenseInputDto input, ExpenseReceipt? receipt)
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
            Notes = input.Notes?.Trim(),
            Receipt = receipt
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
