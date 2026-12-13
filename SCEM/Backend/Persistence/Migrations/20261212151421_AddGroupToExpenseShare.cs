using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGroupToExpenseShare : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "GroupId",
                table: "ExpenseShare",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ExpenseShare_GroupId",
                table: "ExpenseShare",
                column: "GroupId");

            migrationBuilder.AddForeignKey(
                name: "FK_ExpenseShare_Group_GroupId",
                table: "ExpenseShare",
                column: "GroupId",
                principalTable: "Group",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ExpenseShare_Group_GroupId",
                table: "ExpenseShare");

            migrationBuilder.DropIndex(
                name: "IX_ExpenseShare_GroupId",
                table: "ExpenseShare");

            migrationBuilder.DropColumn(
                name: "GroupId",
                table: "ExpenseShare");
        }
    }
}
