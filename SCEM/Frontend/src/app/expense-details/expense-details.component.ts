import { Component, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { firstValueFrom } from 'rxjs';

import { ExpenseService } from '../../services/expense.service';
import { VehicleService } from '../../services/vehicle.service';
import { ExpenseReceiptComponent } from './expense-receipt.component';

interface SplitMember { id: number; name: string; }
interface SplitGroup { id: number; name: string; members: SplitMember[]; }
interface SplitOptions {
  expenseId: number;
  amount: number;
  payerId: number;
  hasExistingShares: boolean;
  groups: SplitGroup[];
}
interface SplitResult {
  expenseId: number;
  groupId: number;
  totalAmount: number;
  allocations: { userId: number; amount: number; isPayer: boolean }[];
  createdDebts: number;
}

@Component({
  selector: 'app-expense-details',
  standalone: true,
  imports: [RouterLink, ExpenseReceiptComponent],
  templateUrl: './expense-details.component.html',
  styleUrls: ['./expense-details.component.css']
})
export class ExpenseDetailsComponent {

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly expenseService = inject(ExpenseService);
  private readonly vehicleService = inject(VehicleService);

  private readonly http = inject(HttpClient);
  private readonly splitApi = 'http://localhost:5123/Expense';

  splitExpenseId: number | null = null;
  splitOptions: SplitOptions | null = null;
  splitLoading = false;
  splitSaving = false;
  splitError = '';
  splitResult: SplitResult | null = null;
  selectedGroupId: number | null = null;
  splitMode: 'equal' | 'custom' = 'equal';
  selectedIds = new Set<number>();
  customAmounts: Record<number, string> = {};
  private splitRequest = 0;

  get splitOpen(): boolean {
    return this.splitExpenseId !== null && this.splitExpenseId === this.expense?.id;
  }

  get splitGroup(): SplitGroup | undefined {
    return this.splitOptions?.groups.find(g => g.id === this.selectedGroupId);
  }

  get selectedMembers(): SplitMember[] {
    return (this.splitGroup?.members ?? [])
      .filter(m => this.selectedIds.has(m.id))
      .sort((a, b) => a.id - b.id);
  }

  get totalCents(): number {
    return Math.round((this.splitOptions?.amount ?? 0) * 100);
  }

  private equalCents(id: number): number {
    const members = this.selectedMembers;
    const index = members.findIndex(m => m.id === id);
    if (index < 0 || !members.length) return 0;
    return Math.floor(this.totalCents / members.length)
      + (index < this.totalCents % members.length ? 1 : 0);
  }

  private parseCents(value: string): number | null {
    const text = value.trim().replace(',', '.');
    if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
    const cents = Math.round(Number(text) * 100);
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
  }

  allocationCents(id: number): number | null {
    if (!this.selectedIds.has(id)) return null;
    return this.splitMode === 'equal'
      ? this.equalCents(id)
      : this.parseCents(this.customAmounts[id] ?? '');
  }

  get allocatedCents(): number {
    return this.selectedMembers.reduce((sum, m) => sum + (this.allocationCents(m.id) ?? 0), 0);
  }

  get remainingCents(): number {
    return this.totalCents - this.allocatedCents;
  }

  get splitValidation(): string {
    const options = this.splitOptions;
    if (!options || !this.splitGroup) return 'Select a group.';
    if (options.hasExistingShares) return 'This expense already has shared costs.';
    if (options.amount <= 0 || options.amount > 1000000 ||
        Math.abs(options.amount * 100 - this.totalCents) > 0.000001) {
      return 'Expense amount must be positive, at most €1,000,000 and use whole cents.';
    }
    if (this.selectedMembers.length < 2 || !this.selectedIds.has(options.payerId)) {
      return 'Select at least two participants, including the payer.';
    }
    if (this.selectedMembers.some(m => {
      const cents = this.allocationCents(m.id);
      return cents === null || cents <= 0 || cents > this.totalCents;
    })) return 'Each selected share must be positive and use whole cents.';
    if (this.remainingCents !== 0) return 'Shares must add up to the full expense amount.';
    return '';
  }

  get canSaveSplit(): boolean {
    return this.splitOpen && !this.splitLoading && !this.splitSaving &&
      !this.isDeleting && !this.splitResult && this.splitValidation === '';
  }

  async openSplit(): Promise<void> {
    const expense = this.expense;
    if (!expense || this.splitSaving || this.isDeleting) return;
    const request = ++this.splitRequest;
    this.splitExpenseId = expense.id;
    this.splitLoading = true;
    this.splitOptions = null;
    this.splitResult = null;
    this.splitError = '';
    this.selectedGroupId = null;
    this.selectedIds = new Set();
    this.customAmounts = {};
    this.splitMode = 'equal';
    try {
      const options = await firstValueFrom(this.http.get<SplitOptions>(
        `${this.splitApi}/${expense.id}/split`
      ));
      if (request !== this.splitRequest || !this.splitOpen) return;
      this.splitOptions = options;
      if (options.groups.length === 1 && !options.hasExistingShares) {
        this.selectSplitGroup(options.groups[0].id.toString());
      }
    } catch (error) {
      if (request === this.splitRequest) this.splitError = this.splitErrorText(error);
    } finally {
      if (request === this.splitRequest) this.splitLoading = false;
    }
  }

  closeSplit(): void {
    if (this.splitSaving) return;
    ++this.splitRequest;
    this.splitExpenseId = null;
    this.splitLoading = false;
  }

  selectSplitGroup(value: string): void {
    if (this.splitSaving) return;
    this.selectedGroupId = value ? Number(value) : null;
    this.selectedIds = new Set(this.splitGroup?.members.map(m => m.id) ?? []);
    this.seedCustomAmounts();
    this.splitError = '';
  }

  toggleParticipant(id: number, checked: boolean): void {
    if (this.splitSaving || id === this.splitOptions?.payerId ||
        !this.splitGroup?.members.some(m => m.id === id)) return;
    if (checked) this.selectedIds.add(id);
    else this.selectedIds.delete(id);
    this.seedCustomAmounts();
    this.splitError = '';
  }

  setSplitMode(mode: 'equal' | 'custom'): void {
    if (this.splitSaving || this.splitMode === mode) return;
    this.splitMode = mode;
    this.seedCustomAmounts();
    this.splitError = '';
  }

  private seedCustomAmounts(): void {
    this.customAmounts = {};
    for (const member of this.selectedMembers) {
      this.customAmounts[member.id] = (this.equalCents(member.id) / 100).toFixed(2);
    }
  }

  setCustomAmount(id: number, value: string): void {
    if (this.splitSaving) return;
    this.customAmounts[id] = value;
    this.splitError = '';
  }

  memberName(id: number): string {
    return this.splitGroup?.members.find(m => m.id === id)?.name ?? `User #${id}`;
  }

  async saveSplit(): Promise<void> {
    const options = this.splitOptions;
    const groupId = this.selectedGroupId;
    if (!this.canSaveSplit || !options || groupId === null) return;
    const confirmed = window.confirm('Save this cost split? New debts will be created for the selected participants.');
    if (!confirmed) return;
    const participants = this.selectedMembers.map(m => this.splitMode === 'equal'
      ? { userId: m.id }
      : { userId: m.id, amount: (this.allocationCents(m.id) ?? 0) / 100 });
    this.splitSaving = true;
    this.splitError = '';
    try {
      this.splitResult = await firstValueFrom(this.http.post<SplitResult>(
        `${this.splitApi}/${options.expenseId}/split`,
        { groupId, mode: this.splitMode, participants }
      ));
      options.hasExistingShares = true;
    } catch (error) {
      this.splitError = this.splitErrorText(error);
      if (error instanceof HttpErrorResponse && error.status === 409) {
        options.hasExistingShares = true;
      }
    } finally {
      this.splitSaving = false;
    }
  }

  private splitErrorText(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0: return 'Cannot connect to backend. Check existing debts before retrying.';
        case 400: return typeof error.error === 'string' ? error.error : 'Invalid split. Check the amounts and participants.';
        case 401: return 'Please log in again.';
        case 403: return 'You are not allowed to split this expense for these participants.';
        case 404: return 'Expense or group unavailable. Only the payer can split an expense.';
        case 409: return 'This expense already has shared costs. No new debts were created by this request.';
      }
    }
    return 'Could not confirm the split. Check existing debts before retrying.';
  }

  isDeleting = false;
  errorMessage = '';

  get expense() {
    return this.expenseService.findExpense(
      Number(this.route.snapshot.paramMap.get('id'))
    );
  }

  get vehicle() {
    return this.expense
      ? this.vehicleService.findVehicle(this.expense.licensePlate)
      : undefined;
  }

  async deleteExpense(): Promise<void> {

    if (this.isDeleting || this.splitSaving) return;

    const expense = this.expense;

    if (!expense) return;

    const confirmed = window.confirm(
      `Delete expense?\n\n` +
      `${expense.category} - ${this.money(expense.amount)}\n\n` +
      `This action cannot be undone.`
    );

    if (!confirmed) return;

    this.isDeleting = true;
    this.errorMessage = '';

    try {

      // DELETE /Expense/{id} - SQLite
      await this.expenseService.deleteExpenseInBackend(expense);

      console.log('Expense permanently deleted:', expense.id);

      await this.router.navigate(['/expenses']);

    } catch (error) {

      console.error('Delete failed:', error);

      if (error instanceof HttpErrorResponse) {

        switch (error.status) {
          case 401:
            this.errorMessage = 'Please log in again.';
            break;

          case 403:
            this.errorMessage = 'You cannot delete this expense.';
            break;

          case 404:
            this.errorMessage = 'Expense not found.';
            break;

          case 409:
            this.errorMessage =
              'This expense has shared costs and cannot be deleted.';
            break;

          case 0:
            this.errorMessage = 'Cannot connect to backend.';
            break;

          default:
            this.errorMessage = 'Could not delete expense.';
        }

      } else {
        this.errorMessage = 'Unexpected error while deleting.';
      }

      window.alert(this.errorMessage);

    } finally {
      this.isDeleting = false;
    }
  }

  money(value: number): string {
    return new Intl.NumberFormat('de-AT', {
      style: 'currency',
      currency: 'EUR'
    }).format(value);
  }

  categoryClass(category: string): string {
    return category.toLowerCase();
  }

  icon(category: string): string {
    switch (category) {
      case 'Fuel': return '⛽';
      case 'Parking': return '🅿️';
      case 'Maintenance': return '🔧';
      default: return '💳';
    }
  }
}