import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface ExpensePayer {
  id: number;
  name: string;
}

export interface Expense {
  id: number;
  category: string;
  amount: number;
  date: string;
  paidBy: string;
  paidById?: number;
  vehicleName: string;
  licensePlate: string;
  tripId: number | null;
  tripRoute: string;
  notes: string;
}

@Injectable({ providedIn: 'root' })
export class ExpenseService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5123/Expense';
  readonly expenses: Expense[] = [];
  private nextLocalId = -1;

  constructor() {
    this.loadExpenses();
  }

  loadExpenses(): void {
    this.http.get<Expense[]>(this.apiUrl).subscribe({
      next: (data) => {
        this.expenses.splice(0, this.expenses.length, ...data);
        console.log('Expenses loaded from SQLite:', data);
      },
      error: (error) => console.error('Error loading expenses:', error)
    });
  }

  getPayers(licensePlate: string): Promise<ExpensePayer[]> {
    return firstValueFrom(this.http.get<ExpensePayer[]>(
      `${this.apiUrl}/payers`, { params: { licensePlate } }
    ));
  }

  async createExpenseInBackend(expense: Omit<Expense, 'id'>): Promise<Expense> {
    const payload = {
      licensePlate: expense.licensePlate,
      category: expense.category,
      amount: expense.amount,
      date: expense.date,
      tripId: expense.tripId,
      notes: expense.notes,
      paidById: expense.paidById
    };
    const created = await firstValueFrom(this.http.post<Expense>(this.apiUrl, payload));
    this.expenses.push(created);
    return created;
  }

  async updateExpenseInBackend(expense: Expense): Promise<void> {
    const payload = {
      licensePlate: expense.licensePlate,
      category: expense.category,
      amount: expense.amount,
      date: expense.date,
      tripId: expense.tripId,
      notes: expense.notes
    };
    await firstValueFrom(this.http.put<void>(`${this.apiUrl}/${expense.id}`, payload));
    const existing = this.findExpense(expense.id);
    if (existing) Object.assign(existing, expense);
  }

  async deleteExpenseInBackend(expense: Expense): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${this.apiUrl}/${expense.id}`));
    this.deleteExpense(expense);
  }

  findExpense(id: number): Expense | undefined {
    return this.expenses.find(expense => expense.id === id);
  }

  addExpense(expense: Omit<Expense, 'id'>): Expense {
    const created: Expense = { ...expense, id: this.nextLocalId-- };
    this.expenses.push(created);
    return created;
  }

  deleteExpense(expense: Expense): void {
    const index = this.expenses.indexOf(expense);
    if (index >= 0) this.expenses.splice(index, 1);
  }
}
