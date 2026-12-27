import { Component, Input, OnChanges, OnDestroy, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Subscription, map, switchMap } from 'rxjs';

interface ReceiptInfo {
  merchant: string | null;
  contentType: string;
  createdAt: string;
}

@Component({
  selector: 'app-expense-receipt',
  standalone: true,
  template: `
    <section class="receipt-card" aria-labelledby="expense-receipt-title">
      <h2 id="expense-receipt-title">Receipt</h2>

      @if (loading) {
        <p class="receipt-status" role="status">Loading receipt...</p>
      } @else if (errorMessage) {
        <p class="receipt-error" role="alert">{{ errorMessage }}</p>
        <button type="button" class="receipt-button" (click)="loadReceipt()">Retry</button>
      } @else if (info && imageUrl) {
        @if (info.merchant) {
          <div class="receipt-merchant">
            <span>Merchant</span>
            <strong>{{ info.merchant }}</strong>
          </div>
        }
        <img class="receipt-image" [src]="imageUrl" alt="Saved expense receipt">
        <a class="receipt-button" [href]="imageUrl" [download]="downloadName">
          Download Receipt
        </a>
      } @else {
        <p class="receipt-status">No receipt attached.</p>
      }
    </section>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .receipt-card {
      margin-top: 16px;
      padding: 18px;
      border: 1px solid rgba(214, 170, 72, .35);
      border-radius: 12px;
      background: rgba(215, 169, 70, .035);
    }
    h2 { margin: 0 0 12px; color: #e5ba60; font-size: 19px; }
    .receipt-status, .receipt-error {
      margin: 0; color: #aaa; font-size: 13px; line-height: 1.5;
    }
    .receipt-error { color: #f59b93; margin-bottom: 12px; }
    .receipt-merchant { display: grid; gap: 5px; margin-bottom: 14px; }
    .receipt-merchant span { color: #aaa; font-size: 12px; }
    .receipt-merchant strong { overflow-wrap: anywhere; color: #f0f0f0; font-size: 15px; }
    .receipt-image {
      display: block;
      width: auto;
      height: auto;
      max-width: 100%;
      max-height: 520px;
      object-fit: contain;
      background: #101010;
      border-radius: 8px;
      border: 1px solid #443722;
      margin-bottom: 14px;
    }
    .receipt-button {
      display: inline-flex; align-items: center; justify-content: center;
      min-height: 40px; padding: 9px 14px;
      background: #211a10; color: #f0c66f; border: 1px solid #97722d;
      border-radius: 8px; text-decoration: none; font: inherit; font-size: 12px;
      font-weight: 700; cursor: pointer;
    }
    .receipt-button:hover { background: #342615; }
    .receipt-button:focus-visible { outline: 2px solid #e8b23d; outline-offset: 3px; }
  `]
})
export class ExpenseReceiptComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) expenseId!: number;

  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5123/Expense';
  private request?: Subscription;

  info: ReceiptInfo | null = null;
  imageUrl = '';
  loading = false;
  errorMessage = '';
  downloadName = 'receipt.png';

  ngOnChanges(): void {
    this.loadReceipt();
  }

  loadReceipt(): void {
    this.clearReceipt();
    if (!Number.isSafeInteger(this.expenseId) || this.expenseId <= 0) return;

    const url = `${this.apiUrl}/${this.expenseId}/receipt`;
    const id = this.expenseId;
    this.loading = true;

    this.request = this.http.get<ReceiptInfo>(`${url}/info`).pipe(
      switchMap(info => this.http.get(url, { responseType: 'blob' }).pipe(
        map(blob => ({ info, blob }))
      ))
    ).subscribe({
      next: ({ info, blob }) => {
        if (blob.type !== 'image/png' && blob.type !== 'image/jpeg') {
          this.loading = false;
          this.errorMessage = 'The saved receipt has an unsupported image format.';
          return;
        }

        this.info = info;
        this.imageUrl = URL.createObjectURL(blob);
        this.downloadName = `receipt-${id}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;
        this.loading = false;
      },
      error: (error: unknown) => {
        this.loading = false;

        if (error instanceof HttpErrorResponse) {
          if (error.status === 404) return;
          if (error.status === 401) {
            this.errorMessage = 'Your session has expired. Please log in again.';
            return;
          }
          if (error.status === 403) {
            this.errorMessage = 'You are not allowed to view this receipt.';
            return;
          }
          if (error.status === 0) {
            this.errorMessage = 'Cannot connect to the backend.';
            return;
          }
        }
        this.errorMessage = 'Could not load the saved receipt. Please retry.';
      }
    });
  }

  private clearReceipt(): void {
    this.request?.unsubscribe();
    this.request = undefined;
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    this.imageUrl = '';
    this.info = null;
    this.loading = false;
    this.errorMessage = '';
  }

  ngOnDestroy(): void {
    this.clearReceipt();
  }
}
