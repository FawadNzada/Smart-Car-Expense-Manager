import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Expense, ExpenseService } from '../../services/expense.service';
@Component({selector:'app-expenses',standalone:true,imports:[RouterLink,DatePipe,FormsModule],templateUrl:'./expenses.component.html',styleUrls:['./expenses.component.css']})
export class ExpensesComponent{
 private readonly expenseService=inject(ExpenseService);activeFilter='All';
 get totalExpenses(){return this.expenseService.expenses.reduce((s,e)=>s+e.amount,0);}
 searchText = '';
 dateFrom = '';
 dateTo = '';
 get invalidDateRange(): boolean {
   return !!(this.dateFrom && this.dateTo && this.dateFrom > this.dateTo);
 }
 get filteredExpenses(): Expense[] {
   if (this.invalidDateRange) return [];
   const query = this.searchText.trim().toLowerCase();
   return this.expenseService.expenses.filter(e => {
     const date = e.date.slice(0, 10);
     return (this.activeFilter === 'All' || e.category === this.activeFilter)
       && (!this.dateFrom || date >= this.dateFrom)
       && (!this.dateTo || date <= this.dateTo)
       && (!query || [e.category, e.vehicleName, e.licensePlate, e.paidBy, e.tripRoute, e.notes]
         .some(value => (value ?? '').toLowerCase().includes(query)));
   }).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
 }
 get filteredTotal(): number {
   return this.filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
 }
 resetFilters(): void {
   this.activeFilter = 'All';
   this.searchText = this.dateFrom = this.dateTo = '';
 }
 setFilter(f:string){this.activeFilter=f;} tabClass(f:string){return this.activeFilter===f?'tab-btn active':'tab-btn';} categoryTotal(c:string){return this.expenseService.expenses.filter(e=>e.category===c).reduce((s,e)=>s+e.amount,0);} money(v:number){return new Intl.NumberFormat('de-AT',{style:'currency',currency:'EUR'}).format(v);} categoryClass(c:string){return c.toLowerCase();} icon(c:string){return c==='Fuel'?'⛽':c==='Parking'?'🅿️':c==='Maintenance'?'🔧':'💳';}
}
