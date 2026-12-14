import { Component, inject, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ProfileService } from '../../services/profile.service';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Router, RouterLink } from '@angular/router';
import Keycloak from 'keycloak-js';

import { Debt, DebtService } from '../../services/debt.service';

interface OptimizationPayment {
  from: string;
  to: string;
  amount: number;
}

interface OptimizationBalance {
  person: string;
  netAmount: number;
}

interface OptimizationResult {
  originalTransfers: number;
  optimizedTransfers: number;
  transfersSaved: number;
  algorithm: string;
  originalPayments: OptimizationPayment[];
  optimizedPayments: OptimizationPayment[];
  netBalances: OptimizationBalance[];
}

@Component({
  selector: 'app-debts',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './debts.component.html',
  styleUrls: ['./debts.component.css']
})
export class DebtsComponent implements OnInit {
  private readonly service = inject(DebtService);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly keycloak = inject(Keycloak);
  private readonly profileService = inject(ProfileService);
  private currentUserId: number | null = null;
  groups: { id: number; name: string }[] = [];
  selectedGroupId: number | null = null;
  groupsLoading = false;
  groupsError = '';
  private groupDebts: Debt[] = [];
  private groupLoading = false;
  private groupError = false;
  private requestVersion = 0;

  private get displayedDebts(): Debt[] {
    return this.selectedGroupId === null ? this.service.debts : this.groupDebts;
  }

  async loadGroups(): Promise<void> {
    this.groupsLoading = true;
    this.groupsError = '';
    try {
      this.groups = await firstValueFrom(this.http.get<{ id: number; name: string }[]>(
        'http://localhost:5123/Group'
      ));
    } catch (error) {
      this.groupsError = 'Could not load groups.';
      console.error(error);
    } finally {
      this.groupsLoading = false;
    }
  }

  async selectGroup(value: string): Promise<void> {
    if (this.actionBusyId !== null) return;
    this.selectedGroupId = value === '' ? null : Number(value);
    this.activeFilter = 'All';
    await Promise.all([
      this.refreshDebts(),
      this.loadOptimization(this.selectedGroupId === null ? 'mine' : 'group')
    ]);
  }

  get selectedGroupName(): string {
    return this.groups.find(group => group.id === this.selectedGroupId)?.name ?? '';
  }

  activeFilter: 'All' | 'Open' | 'Paid' = 'All';
  actionBusyId: number | null = null;
  actionError = '';

  optimizationMode: 'mine' | 'group' | 'demo' = 'mine';
  private optimizationRequestVersion = 0;
  optimization: OptimizationResult | null = null;
  optimizationLoading = false;
  optimizationError = '';

  ngOnInit(): void {
    void this.profileService.getProfile().then(profile => {
      this.currentUserId = profile.id;
    }).catch(error => console.error('Could not load profile:', error));
    void this.loadGroups();

    // DebtService loads once on creation. Refresh when returning to this page.
    if (!this.service.isLoading) {
      void this.refreshDebts();
    }

    void this.loadOptimization();
  }

  get isLoading(): boolean {
    return this.selectedGroupId === null ? this.service.isLoading : this.groupLoading;
  }

  get hasLoadError(): boolean {
    return this.selectedGroupId === null
      ? this.service.errorMessage === 'Could not load debts from the backend.'
      : this.groupError;
  }

  get filteredDebts(): Debt[] {
    const allDebts = [...this.displayedDebts]
      .sort((a, b) => b.id - a.id);

    return this.activeFilter === 'All'
      ? allDebts
      : allDebts.filter(debt => debt.status === this.activeFilter);
  }

  get openAmount(): number {
    return this.displayedDebts
      .filter(debt => debt.status === 'Open')
      .reduce((total, debt) => total + debt.amount, 0);
  }

  get paidAmount(): number {
    return this.displayedDebts
      .filter(debt => debt.status === 'Paid')
      .reduce((total, debt) => total + debt.amount, 0);
  }

  get openCount(): number {
    return this.displayedDebts.filter(debt => debt.status === 'Open').length;
  }

  get paidCount(): number {
    return this.displayedDebts.filter(debt => debt.status === 'Paid').length;
  }

  setFilter(filter: string): void {
    if (filter === 'All' || filter === 'Open' || filter === 'Paid') {
      this.activeFilter = filter;
    }
  }

  statusClass(status: string): string {
    return status === 'Paid' ? 'paid' : 'open';
  }

  money(amount: number): string {
    return new Intl.NumberFormat('de-AT', {
      style: 'currency',
      currency: 'EUR'
    }).format(amount);
  }

  openDebt(id: number): void {
    if (this.selectedGroupId === null) void this.router.navigate(['/debts', id]);
  }

  async refreshDebts(): Promise<void> {
    const version = ++this.requestVersion;
    const groupId = this.selectedGroupId;
    this.actionError = '';
    this.groupDebts = [];
    this.groupError = false;
    this.groupLoading = false;
    if (groupId === null) {
      if (!this.service.isLoading) {
        try { await this.service.loadDebts(); }
        catch (error) { console.error(error); }
      }
      return;
    }
    this.groupLoading = true;
    try {
      const debts = await this.service.getGroupDebts(groupId);
      if (version === this.requestVersion) this.groupDebts = debts;
    } catch (error) {
      if (version === this.requestVersion) this.groupError = true;
      console.error(error);
    } finally {
      if (version === this.requestVersion) this.groupLoading = false;
    }
  }

  // Read-only payment suggestions for the selected scope.
  async loadOptimization(mode: 'mine' | 'group' | 'demo' = this.optimizationMode): Promise<void> {
    const groupId = this.selectedGroupId;
    if (mode === 'group' && groupId === null) mode = 'mine';

    const version = ++this.optimizationRequestVersion;
    this.optimizationMode = mode;
    this.optimizationLoading = true;
    this.optimizationError = '';
    this.optimization = null;

    const path = mode === 'group' ? `group/${groupId}` : mode;
    try {
      const result = await firstValueFrom(
        this.http.get<OptimizationResult>(
          `http://localhost:5123/Debt/optimization/${path}`
        )
      );
      if (version === this.optimizationRequestVersion) {
        this.optimization = result;
      }
    } catch (error) {
      if (version !== this.optimizationRequestVersion) return;
      console.error('Debt optimization could not be loaded:', error);
      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.optimizationError = 'The selected group is unavailable or access was denied.';
      } else {
        this.optimizationError =
          'Optimization unavailable. Check the backend and your login.';
      }
    } finally {
      if (version === this.optimizationRequestVersion) this.optimizationLoading = false;
    }
  }

  // Stable database IDs, not display names, determine UI permissions.
  canManageDebt(debt: Debt): boolean {
    return this.keycloak.authenticated === true &&
      this.currentUserId !== null && debt.creditorId === this.currentUserId;
  }

  async markAsPaid(debt: Debt): Promise<void> {
    await this.updatePaymentStatus(debt, true);
  }

  async reopenDebt(debt: Debt): Promise<void> {
    await this.updatePaymentStatus(debt, false);
  }

  private async updatePaymentStatus(debt: Debt, isPaid: boolean): Promise<void> {
    if (!this.canManageDebt(debt)) {
      this.actionError =
        'Only the person who paid the expense can confirm or reopen a payment.';
      return;
    }

    if (this.actionBusyId !== null || this.isLoading) {
      return;
    }

    this.actionBusyId = debt.id;
    this.actionError = '';

    try {
      await this.service.setDebtPaymentStatusInBackend(debt, isPaid);
      if (this.selectedGroupId !== null) await this.refreshDebts();
      if (this.optimizationMode !== 'demo') {
        await this.loadOptimization();
      }
    } catch (error) {
      console.error('Could not update payment status:', error);

      if (error instanceof HttpErrorResponse && error.status === 403) {
        this.actionError =
          'Only the person who paid the expense can confirm or reopen a payment.';
      } else if (error instanceof HttpErrorResponse && error.status === 401) {
        this.actionError = 'Please log in again and retry.';
      } else {
        this.actionError = 'Payment status could not be saved. Please try again.';
      }
    } finally {
      this.actionBusyId = null;
    }
  }
}
