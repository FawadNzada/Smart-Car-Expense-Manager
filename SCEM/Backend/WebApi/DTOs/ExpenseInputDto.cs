#pragma warning disable CS1591

namespace WebApi.DTOs;

public record ExpenseInputDto(
    string LicensePlate,
    string Category,
    decimal Amount,
    string Date,
    int? TripId,
    string? Notes,
    int? PaidById = null
);