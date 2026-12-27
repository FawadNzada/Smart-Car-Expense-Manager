import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { Expense, ExpenseService } from '../../services/expense.service';

interface AmountRow {
  label: string;
  amount: number;
  percentage: number;
}

export function buildCostAnalysis(expenses: readonly Expense[], today = new Date()) {
  // All calculations use integer cents.
  const cents = (value: number) => Math.round(value * 100);
  const monthKey = (date: Date) =>
    date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
  const currentMonth = monthKey(today);
  const previousDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const previousMonth = monthKey(previousDate);
  const todayKey = currentMonth + '-' + String(today.getDate()).padStart(2, '0');
  const previousDays = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
  const previousCutoff = previousMonth + '-' +
    String(Math.min(today.getDate(), previousDays)).padStart(2, '0');

  const months = Array.from({ length: 6 }, (_, index) =>
    new Date(today.getFullYear(), today.getMonth() - 5 + index, 1)
  );
  const firstDay = monthKey(months[0]) + '-01';

  const records = expenses.filter(expense =>
    expense.id > 0 &&
    Number.isFinite(expense.amount) &&
    expense.amount > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(expense.date.slice(0, 10)) &&
    expense.date.slice(0, 10) >= firstDay &&
    expense.date.slice(0, 10) <= todayKey
  );

  const amountFor = (items: readonly Expense[]) =>
    items.reduce((sum, expense) => sum + cents(expense.amount), 0);

  const total = amountFor(records);
  const monthlyTotals = months.map(date => ({
    key: monthKey(date),
    label: new Intl.DateTimeFormat('en-GB', {
      month: 'short',
      year: 'numeric'
    }).format(date),
    amount: amountFor(records.filter(expense =>
      expense.date.slice(0, 7) === monthKey(date)
    ))
  }));

  const maxMonth = Math.max(0, ...monthlyTotals.map(month => month.amount));
  const monthly: AmountRow[] = monthlyTotals.map(month => ({
    label: month.label,
    amount: month.amount / 100,
    percentage: maxMonth ? month.amount * 100 / maxMonth : 0
  }));

  const categoryTotals = new Map<string, { label: string; amount: number }>();

  for (const expense of records) {
    const label = expense.category.trim() || 'Other';
    const key = label.toLowerCase();
    const existing = categoryTotals.get(key);
    categoryTotals.set(key, {
      label: existing?.label ?? label,
      amount: (existing?.amount ?? 0) + cents(expense.amount)
    });
  }

  const categories: AmountRow[] = Array.from(categoryTotals.values())
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
    .map(category => ({
      label: category.label,
      amount: category.amount / 100,
      percentage: total ? category.amount * 100 / total : 0
    }));

  const current = monthlyTotals[5].amount;
  // Compare equivalent elapsed days, not a partial month against a full month.
  const previous = amountFor(records.filter(expense =>
    expense.date.slice(0, 7) === previousMonth &&
    expense.date.slice(0, 10) <= previousCutoff
  ));

  return {
    total: total / 100,
    count: records.length,
    average: records.length ? total / 100 / records.length : 0,
    monthly,
    categories,
    highestCategory: categories.length ? categories[0] : null,
    current: current / 100,
    previous: previous / 100,
    difference: (current - previous) / 100,
    changePercent: previous > 0 ? (current - previous) * 100 / previous : null,
    previousMonthLabel: monthly[4].label,
    currentMonthLabel: monthly[5].label,
    currentCutoff: todayKey,
    previousCutoff
  };
}

type CostAnalysisData = ReturnType<typeof buildCostAnalysis>;

interface AiSummaryState {
  key: string;
  text?: string;
  error?: string;
}

@Component({
  selector: 'app-cost-analysis',
  standalone: true,
  templateUrl: './cost-analysis.component.html',
  styleUrls: ['./cost-analysis.component.css']
})
export class CostAnalysisComponent {
  private readonly expenseService = inject(ExpenseService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly aiApiUrl = 'http://localhost:5123/AiCostSummary';

  readonly summaryLoading = signal(false);
  readonly summaryState = signal<AiSummaryState | null>(null);

  selectedPlate = '';

  private normalizePlate(value: string): string {
    return value.trim().toUpperCase();
  }

  get vehicles(): { plate: string; name: string }[] {
    const vehicles = new Map<string, { plate: string; name: string }>();

    for (const expense of this.expenseService.expenses) {
      const plate = this.normalizePlate(expense.licensePlate);

      if (expense.id > 0 && plate && !vehicles.has(plate)) {
        vehicles.set(plate, { plate, name: expense.vehicleName || plate });
      }
    }

    return Array.from(vehicles.values()).sort((a, b) =>
      a.name.localeCompare(b.name) || a.plate.localeCompare(b.plate)
    );
  }

  selectVehicle(plate: string): void {
    this.selectedPlate = plate;
    this.summaryState.set(null);
  }

  get analysis() {
    const expenses = this.expenseService.expenses.filter(expense =>
      !this.selectedPlate ||
      this.normalizePlate(expense.licensePlate) === this.selectedPlate
    );

    return buildCostAnalysis(expenses);
  }

  private summaryPayload(data: CostAnalysisData) {
    return {
      total: data.total,
      count: data.count,
      highestCategory: data.highestCategory?.label ?? '',
      highestCategoryAmount: data.highestCategory?.amount ?? 0,
      currentMonthAmount: data.current,
      previousMonthAmount: data.previous
    };
  }

  summaryKey(data: CostAnalysisData): string {
    return JSON.stringify({
      plate: this.selectedPlate,
      currentCutoff: data.currentCutoff,
      previousCutoff: data.previousCutoff,
      ...this.summaryPayload(data)
    });
  }

  async generateSummary(data: CostAnalysisData): Promise<void> {
    if (this.summaryLoading() || data.count === 0 || !data.highestCategory) {
      return;
    }

    const key = this.summaryKey(data);
    this.summaryLoading.set(true);
    this.summaryState.set(null);

    try {
      const result = await firstValueFrom(
        this.http.post<{ summary: string }>(
          this.aiApiUrl,
          this.summaryPayload(data)
        ).pipe(takeUntilDestroyed(this.destroyRef))
      );

      const text = result?.summary?.trim();
      if (!text) {
        this.summaryState.set({
          key,
          error: 'The AI returned an empty summary. Please try again.'
        });
        return;
      }

      this.summaryState.set({ key, text });
    } catch (error) {
      this.summaryState.set({
        key,
        error: this.summaryErrorMessage(error)
      });
    } finally {
      this.summaryLoading.set(false);
    }
  }

  private summaryErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 401:
          return 'Your session has expired. Please sign in again.';
        case 403:
          return 'You do not have permission to generate a summary.';
        case 0:
          return 'Cannot connect to the SCEM backend.';
        case 503:
          return 'Ollama is unavailable. Please start Ollama and try again.';
        case 504:
          return 'The local AI took too long to respond. Please try again.';
        case 502:
          return 'Ollama could not generate a cost summary. Check the local model.';
      }
    }

    return 'Could not generate the cost summary. Please try again.';
  }

  money(value: number): string {
    return new Intl.NumberFormat('de-AT', {
      style: 'currency',
      currency: 'EUR'
    }).format(value);
  }

  percent(value: number): string {
    return new Intl.NumberFormat('en-GB', {
      maximumFractionDigits: 1
    }).format(value) + '%';
  }
}
