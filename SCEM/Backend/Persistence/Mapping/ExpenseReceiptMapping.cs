using Core.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Persistence.Mapping;

public static class ExpenseReceiptMapping
{
    public static void Map(this EntityTypeBuilder<ExpenseReceipt> entity)
    {
        entity.ToTable("ExpenseReceipt");
        entity.HasKey(receipt => receipt.ExpenseId);

        entity.Property(receipt => receipt.Image).IsRequired();
        entity.Property(receipt => receipt.ContentType).HasMaxLength(32).IsRequired();
        entity.Property(receipt => receipt.Merchant).HasMaxLength(120);
        entity.Property(receipt => receipt.CreatedAt).IsRequired();

        entity.HasOne(receipt => receipt.Expense)
            .WithOne(expense => expense.Receipt)
            .HasForeignKey<ExpenseReceipt>(receipt => receipt.ExpenseId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
