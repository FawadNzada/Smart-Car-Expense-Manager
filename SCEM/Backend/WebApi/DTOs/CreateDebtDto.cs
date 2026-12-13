#pragma warning disable CS1591

namespace WebApi.DTOs;

public record CreateDebtDto(
    int ExpenseId,
    int DebtorId,
    decimal Amount,
    int? GroupId = null
);
