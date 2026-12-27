import { Component, OnDestroy, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { VehicleService } from '../../services/vehicle.service';
import { TripService } from '../../services/trip.service';
import { Expense, ExpenseService, ExpensePayer } from '../../services/expense.service';

interface ReceiptScanResult {
  text: string;
  amount: number | null;
  date: string | null;
  merchant: string | null;
  category: string;
  confidence: number;
  warnings: string[];
}

@Component({
  selector: 'app-create-expense',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './create-expense.component.html',
  styleUrls: ['./create-expense.component.css'],
  styles: [`
    .receipt-panel {
      margin-bottom: 24px;
      padding: 18px;
      border: 1px solid rgba(214, 170, 72, .35);
      border-radius: 14px;
      background: rgba(215, 169, 70, .035);
    }
    .receipt-panel h2 { margin: 0 0 6px; font-size: 19px; color: #e5ba60; }
    .receipt-hint { color: #aaa; font-size: 13px; line-height: 1.5; margin: 8px 0 14px; }
    .receipt-panel input[type="file"] { display: none !important; }
    .receipt-controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .receipt-control {
      display: inline-flex; align-items: center; justify-content: center;
      border: 1px solid #97722d; border-radius: 9px; padding: 10px 13px;
      background: #171510; color: #f0c66f; cursor: pointer; font: inherit; font-size: 13px;
    }
    .receipt-control:hover:not(:disabled) { background: #292112; }
    .receipt-control:disabled { opacity: .5; cursor: not-allowed; }
    .receipt-control.primary { background: #88621b; color: #fff; font-weight: 700; }
    .receipt-control.remove { border-color: #5b5147; color: #d3c7b9; }
    .receipt-preview { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin: 16px 0; }
    .receipt-preview img {
      display: block; max-width: 100%; width: 110px; height: 145px;
      object-fit: contain; border-radius: 8px; background: #0c0c0c;
      border: 1px solid #3c3323;
    }
    .receipt-filename { min-width: 0; overflow-wrap: anywhere; color: #ccc; font-size: 13px; margin: 0; }
    .receipt-result { color: #dfc28b; font-size: 13px; line-height: 1.5; margin: 12px 0; }
    .receipt-result ul { margin: 8px 0; padding-left: 20px; }
    .receipt-result details { margin-top: 8px; }
    .receipt-result summary { cursor: pointer; }
    .receipt-result pre { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 220px; overflow: auto; color: #ddd; }
    .receipt-panel .form-group { margin: 12px 0 0; }
    .receipt-error { margin: 12px 0 0; }
  `]
})
export class CreateExpenseComponent implements OnDestroy {

  private readonly vehicleService = inject(VehicleService);
  private readonly tripService = inject(TripService);
  private readonly expenseService = inject(ExpenseService);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5123';

  receiptFile: File | null = null;
  receiptPreviewUrl = '';
  merchant = '';
  receiptResult: ReceiptScanResult | null = null;
  receiptError = '';
  isScanning = false;
  private destroyed = false;

  // =========================================
  // FORMULAR
  // =========================================

  selectedLicensePlate = '';
  selectedTripId = 0;
  selectedPayerId: number | null = null;
  payers: ExpensePayer[] = [];
  isLoadingPayers = false;
  payerError = '';
  private payerRequest = 0;

  get selectedPayer() {
    return this.payers.find(payer => payer.id === this.selectedPayerId);
  }

  category = 'Fuel';
  amount = 0;

  expenseDate = this.localDate(new Date());

  notes = '';
  errorMessage = '';

  isSaving = false;

  // =========================================
  // FAHRZEUGE
  // =========================================

  get vehicles() {
    return this.vehicleService.vehicles;
  }

  get selectedVehicle() {
    return this.vehicleService.findVehicle(
      this.selectedLicensePlate
    );
  }

  // =========================================
  // FAHRTEN
  // =========================================

  get availableTrips() {

    return this.tripService.trips.filter(
      trip =>
        trip.licensePlate.toLowerCase() ===
        this.selectedLicensePlate.toLowerCase()
    );
  }

  get selectedTrip() {

    if (!this.selectedTripId) {
      return undefined;
    }

    return this.tripService.findTrip(
      Number(this.selectedTripId)
    );
  }

  // =========================================
  // FAHRZEUG GEÄNDERT
  // =========================================

  async vehicleChanged(): Promise<void> {
    this.selectedTripId = 0;
    this.selectedPayerId = null;
    this.payers = [];
    this.payerError = '';
    const request = ++this.payerRequest;
    const plate = this.selectedLicensePlate;
    this.isLoadingPayers = !!plate;
    if (!plate) return;

    try {
      const payers = await this.expenseService.getPayers(plate);
      if (request !== this.payerRequest) return;
      this.payers = payers;
      if (payers.length === 0) {
        this.payerError = 'No eligible payers found.';
      }
    } catch (error) {
      if (request !== this.payerRequest) return;
      console.error('Error loading payers:', error);
      this.payerError = 'Could not load payers. Please select the vehicle again.';
    } finally {
      if (request === this.payerRequest) this.isLoadingPayers = false;
    }
  }

  // =========================================
  // LOKALES DATUM
  // =========================================

  private localDate(date: Date): string {

    const year = date.getFullYear();

    const month = String(
      date.getMonth() + 1
    ).padStart(2, '0');

    const day = String(
      date.getDate()
    ).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  // =========================================
  // RECEIPT UPLOAD AND OCR
  // =========================================

  selectReceipt(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.isScanning || this.isSaving) return;

    if (!/^(image\/jpeg|image\/png)$/.test(file.type) &&
        !(file.type === '' && /\.(jpe?g|png)$/i.test(file.name))) {
      this.receiptError = 'Choose a JPEG or PNG receipt.';
      return;
    }
    if (file.size === 0 || file.size > 10 * 1024 * 1024) {
      this.receiptError = 'The receipt image must be between 1 byte and 10 MB.';
      return;
    }

    this.removeReceipt();
    this.receiptFile = file;
    this.receiptPreviewUrl = URL.createObjectURL(file);
  }

  removeReceipt(): void {
    if (this.isScanning || this.isSaving) return;
    if (this.receiptPreviewUrl) URL.revokeObjectURL(this.receiptPreviewUrl);
    this.receiptFile = null;
    this.receiptPreviewUrl = '';
    this.receiptResult = null;
    this.receiptError = '';
    this.merchant = '';
    // Already-entered expense fields remain editable and are not cleared.
  }

  async scanReceipt(): Promise<void> {
    const file = this.receiptFile;
    if (!file || this.isScanning || this.isSaving) return;

    this.isScanning = true;
    this.receiptError = '';
    this.receiptResult = null;
    const body = new FormData();
    body.append('File', file, file.name);

    try {
      const result = await firstValueFrom(
        this.http.post<ReceiptScanResult>(`${this.apiUrl}/Receipt/scan`, body)
      );
      if (this.destroyed) return;

      this.receiptResult = result;
      if (typeof result.amount === 'number' && Number.isFinite(result.amount) &&
          result.amount > 0) {
        this.amount = result.amount;
      }
      if (result.date && /^\d{4}-\d{2}-\d{2}$/.test(result.date) &&
          result.date <= this.localDate(new Date())) {
        this.expenseDate = result.date;
      }
      if (result.merchant) this.merchant = result.merchant.slice(0, 120);
      if (['Fuel', 'Parking', 'Maintenance', 'Other'].includes(result.category)) {
        this.category = result.category;
      }
    } catch (error) {
      if (this.destroyed) return;
      this.receiptError = this.apiError(error, 'Could not scan this receipt. Enter the expense manually or try another photo.');
    } finally {
      if (!this.destroyed) this.isScanning = false;
    }
  }

  private apiError(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'Your session has expired. Please log in again.';
      if (error.status === 0) return 'Cannot connect to the backend.';
      const message = error.error?.message;
      if (typeof message === 'string' && message.length <= 300) return message;
    }
    return fallback;
  }

  private async createExpenseWithReceipt(expense: Omit<Expense, 'id'>, file: File): Promise<Expense> {
    const body = new FormData();
    body.append('LicensePlate', expense.licensePlate);
    body.append('Category', expense.category);
    body.append('Amount', expense.amount.toFixed(2));
    body.append('Date', expense.date);
    if (expense.paidById != null) body.append('PaidById', String(expense.paidById));
    if (expense.tripId != null && expense.tripId > 0) body.append('TripId', String(expense.tripId));
    if (expense.notes) body.append('Notes', expense.notes);
    if (this.merchant.trim()) body.append('Merchant', this.merchant.trim());
    body.append('File', file, file.name);

    const created = await firstValueFrom(
      this.http.post<Expense>(`${this.apiUrl}/Expense/with-receipt`, body)
    );
    this.expenseService.expenses.push(created);
    return created;
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.receiptPreviewUrl) URL.revokeObjectURL(this.receiptPreviewUrl);
  }

  // =========================================
  // AUSGABE ERSTELLEN
  // =========================================

  async saveExpense(): Promise<void> {

    if (this.isSaving || this.isScanning) {
      return;
    }

    this.errorMessage = '';

    const vehicle = this.selectedVehicle;
    const trip = this.selectedTrip;

    // =====================================
    // VALIDIERUNG
    // =====================================

    if (!vehicle) {

      this.errorMessage =
        'Please select a vehicle.';

      return;
    }

    const payer = this.selectedPayer;
    if (this.isLoadingPayers || !payer) {
      this.errorMessage = 'Please select an eligible payer.';
      return;
    }

    if (!this.category.trim()) {

      this.errorMessage =
        'Please select a category.';

      return;
    }

    if (
      !Number.isFinite(this.amount) ||
      this.amount <= 0
    ) {

      this.errorMessage =
        'Amount must be greater than 0.';

      return;
    }

    if (
      Math.abs(this.amount * 100 -
        Math.round(this.amount * 100)) > 0.000001
    ) {

      this.errorMessage =
        'Amount can have a maximum of two decimal places.';

      return;
    }

    if (!this.expenseDate) {

      this.errorMessage =
        'Please select a date.';

      return;
    }

    if (
      this.expenseDate >
      this.localDate(new Date())
    ) {

      this.errorMessage =
        'Expense date cannot be in the future.';

      return;
    }

    if (this.selectedTripId && !trip) {

      this.errorMessage =
        'The selected trip was not found.';

      return;
    }

    if (
      trip &&
      trip.licensePlate.toLowerCase() !==
      vehicle.licensePlate.toLowerCase()
    ) {

      this.errorMessage =
        'The selected trip does not belong to this vehicle.';

      return;
    }

    if (this.notes.trim().length > 1024) {

      this.errorMessage =
        'Notes cannot exceed 1024 characters.';

      return;
    }

    // =====================================
    // POST /Expense
    // =====================================

    if (this.receiptFile && this.merchant.trim().length > 120) {
      this.errorMessage = 'Merchant cannot exceed 120 characters.';
      return;
    }

    this.isSaving = true;

    try {

      const expense: Omit<Expense, 'id'> = {

          vehicleName: vehicle.name,

          licensePlate: vehicle.licensePlate,

          category: this.category,

          amount: this.amount,

          date: this.expenseDate,

          paidBy: payer.name,
          paidById: payer.id,

          tripId: trip?.id ?? null,

          tripRoute: trip
            ? `${trip.startLocation} → ${trip.destination}`
            : '',

          notes: this.notes.trim()
      };

      const created = this.receiptFile
        ? await this.createExpenseWithReceipt(expense, this.receiptFile)
        : await this.expenseService.createExpenseInBackend(expense);

      console.log('Expense created in SQLite:', created.id);

      await this.router.navigate([
        '/expenses'
      ]);

    } catch (error) {

      console.error(
        'Error creating expense:',
        error
      );

      if (error instanceof HttpErrorResponse) {

        switch (error.status) {

          case 400:

            this.errorMessage =
              this.apiError(error, 'Invalid expense data. Please check your entries.');

            break;

          case 401:

            this.errorMessage =
              'Your session has expired. Please log in again.';

            break;

          case 403:

            this.errorMessage =
              'You do not have permission to create expenses.';

            break;

          case 404:

            this.errorMessage =
              'The selected vehicle was not found.';

            break;

          case 409:

            this.errorMessage =
              'The expense could not be created due to a conflict.';

            break;

          case 0:

            this.errorMessage =
              'Cannot connect to the backend.';

            break;

          default:

            this.errorMessage =
              'Could not create expense. Please try again.';
        }

      } else {

        this.errorMessage =
          'An unexpected error occurred.';
      }

    } finally {

      this.isSaving = false;
    }
  }

  // =========================================
  // GELDBETRAG FORMATIEREN
  // =========================================

  money(value: number): string {

    return new Intl.NumberFormat(
      'de-AT',
      {
        style: 'currency',
        currency: 'EUR'
      }
    ).format(value);
  }
}
