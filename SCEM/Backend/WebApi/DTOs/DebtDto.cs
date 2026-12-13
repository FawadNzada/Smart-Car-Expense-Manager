#pragma warning disable CS1591

using System;

namespace WebApi.DTOs;

public record DebtDto(
    int Id,
    int ExpenseId,
    string Category,
    int DebtorId,
    string Debtor,
    int CreditorId,
    string Creditor,
    decimal Amount,
    bool IsPaid,
    DateTime? PaidAt,
    int? GroupId = null
);