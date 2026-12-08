#pragma warning disable CS1591

namespace WebApi.DTOs;

public record ExpenseDto(
    int Id,
    string Category,
    decimal Amount,
    string Date,
    string PaidBy,
    string VehicleName,
    string LicensePlate,
    int? TripId,
    string TripRoute,
    string Notes,
    int PaidById = 0
);
