using System;

namespace Core.Entities;

/// <summary>
/// A private receipt image associated with exactly one recorded expense.
/// </summary>
public class ExpenseReceipt
{
    public int ExpenseId { get; set; }
    public Expense? Expense { get; set; }

    public required byte[] Image { get; set; }
    public required string ContentType { get; set; }
    public string? Merchant { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
