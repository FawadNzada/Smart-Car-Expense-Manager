import { Component, inject, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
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
  private currentUserName = '';

  activeFilter: 'All' | 'Open' | 'Paid' = 'All';
  actionBusyId: number | null = null;
  actionError = '';

  optimizationMode: 'mine' | 'demo' = 'mine';
  optimization: OptimizationResult | null = null;
  optimizationLoading = false;
  optimizationError = '';

  ngOnInit(): void {
    // UI visibility only. The backend still enforces the creditor's user ID.
    this.currentUserName = this.nameFromToken();

    if (!this.currentUserName && this.keycloak.authenticated) {
      void this.keycloak.loadUserProfile().then(profile => {
        this.currentUserName = this.normalizeName(
          `${profile.firstName ?? ''} ${profile.lastName ?? ''}`
        );
      }).catch(() => {
        // If identity cannot be verified, do not show payment controls.
      });
    }

    // DebtService loads once on creation. Refresh when returning to this page.
    if (!this.service.isLoading) {
      void this.refreshDebts();
    }

    void this.loadOptimization();
  }

  get isLoading(): boolean {
    return this.service.isLoading;
  }

  get hasLoadError(): boolean {
    return this.service.errorMessage === 'Could not load debts from the backend.';
  }

  get filteredDebts(): Debt[] {
    const allDebts = [...this.service.debts]
      .sort((a, b) => b.id - a.id);

    return this.activeFilter === 'All'
      ? allDebts
      : allDebts.filter(debt => debt.status === this.activeFilter);
  }

  get openAmount(): number {
    return this.service.debts
      .filter(debt => debt.status === 'Open')
      .reduce((total, debt) => total + debt.amount, 0);
  }

  get paidAmount(): number {
    return this.service.debts
      .filter(debt => debt.status === 'Paid')
      .reduce((total, debt) => total + debt.amount, 0);
  }

  get openCount(): number {
    return this.service.debts.filter(debt => debt.status === 'Open').length;
  }

  get paidCount(): number {
    return this.service.debts.filter(debt => debt.status === 'Paid').length;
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
    void this.router.navigate(['/debts', id]);
  }

  async refreshDebts(): Promise<void> {
    if (this.service.isLoading) {
      return;
    }

    this.actionError = '';

    try {
      await this.service.loadDebts();
    } catch (error) {
      console.error('Could not refresh debts:', error);
      // The service already exposes its loading error for the view.
    }
  }

  // Only a preview: GET does not change saved debts or transfer money.
  async loadOptimization(mode: 'mine' | 'demo' = this.optimizationMode): Promise<void> {
    this.optimizationMode = mode;
    this.optimizationLoading = true;
    this.optimizationError = '';
    this.optimization = null;

    try {
      this.optimization = await firstValueFrom(
        this.http.get<OptimizationResult>(
          `http://localhost:5123/Debt/optimization/${mode}`
        )
      );
    } catch (error) {
      console.error('Debt optimization could not be loaded:', error);
      this.optimizationError =
        'Optimization unavailable. Check the backend and your login.';
    } finally {
      this.optimizationLoading = false;
    }
  }

  // The backend verifies creditor identity by ID. Display names are used
  // here only to avoid showing unavailable actions in this existing UI.
  canManageDebt(debt: Debt): boolean {
    return this.keycloak.authenticated === true &&
      this.currentUserName.length > 0 &&
      this.currentUserName === this.normalizeName(debt.toPerson);
  }

  private nameFromToken(): string {
    const claims = this.keycloak.tokenParsed;
    if (!claims) return '';

    const first = typeof claims['given_name'] === 'string'
      ? claims['given_name'] : '';
    const last = typeof claims['family_name'] === 'string'
      ? claims['family_name'] : '';
    const fullName = `${first} ${last}`.trim();
    const name = typeof claims['name'] === 'string' ? claims['name'] : '';

    return this.normalizeName(fullName || name);
  }

  private normalizeName(value: string): string {
    return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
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
      if (this.optimizationMode === 'mine') {
        await this.loadOptimization('mine');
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
