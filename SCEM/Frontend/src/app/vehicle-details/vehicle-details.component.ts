import { Component, inject } from '@angular/core';

import {
  ActivatedRoute,
  Router,
  RouterLink
} from '@angular/router';

import {
  Vehicle,
  VehicleService
} from '../../services/vehicle.service';

import {
  Group,
  GroupService
} from '../../services/group.service';

import {
  Expense,
  ExpenseService
} from '../../services/expense.service';

import Keycloak from 'keycloak-js';

@Component({
  selector: 'app-vehicle-details',
  standalone: true,

  imports: [
    RouterLink
  ],

  templateUrl:
    './vehicle-details.component.html',

  styleUrls: [
    './vehicle-details.component.css'
  ]
})
export class VehicleDetailsComponent {

  private readonly route =
    inject(ActivatedRoute);

  private readonly router =
    inject(Router);

  private readonly vehicleService =
    inject(VehicleService);

  private readonly groupService =
    inject(GroupService);

  private readonly expenseService =
    inject(ExpenseService);

  private readonly keycloak =
    inject(Keycloak);


  showDeleteConfirmation = false;

  isDeleting = false;

  errorMessage = '';


  // =========================================
  // ADMINISTRATOR-BERECHTIGUNG
  // =========================================

  get canManageVehicle(): boolean {

    return this.keycloak.authenticated === true
      && this.keycloak.hasResourceRole(
        'myAdminRole',
        'myTestUI'
      )
      && this.keycloak.hasResourceRole(
        'myUserRole',
        'myTestUI'
      );
  }


  // =========================================
  // KENNZEICHEN NORMALISIEREN
  // =========================================

  private normalizePlate(value: string): string {

    return value.trim().toLowerCase();
  }


  // =========================================
  // ZUGEORDNETE GRUPPEN
  // =========================================

  get assignedGroups(): Group[] {

    const plate =
      this.normalizePlate(this.licensePlate);

    if (!plate) {
      return [];
    }

    return this.groupService.groups.filter(
      group =>
        group.vehicleLicensePlates.some(
          value =>
            this.normalizePlate(value) === plate
        )
    );
  }


  // =========================================
  // FAHRZEUGBEZOGENE AUSGABEN
  // =========================================

  get vehicleExpenses(): Expense[] {

    const plate =
      this.normalizePlate(this.licensePlate);

    if (!plate) {
      return [];
    }

    return this.expenseService.expenses

      .filter(
        expense =>
          this.normalizePlate(
            expense.licensePlate
          ) === plate
      )

      .sort(
        (a, b) =>
          b.date.localeCompare(a.date)
      );
  }


  // =========================================
  // GESAMTKOSTEN
  // =========================================

  get totalVehicleExpenses(): number {

    return this.vehicleExpenses.reduce(
      (sum, expense) =>
        sum + expense.amount,
      0
    );
  }


  // =========================================
  // EURO-FORMATIERUNG
  // =========================================

  formatMoney(value: number): string {

    return new Intl.NumberFormat('de-AT', {

      style: 'currency',

      currency: 'EUR'

    }).format(value);
  }


  // =========================================
  // KENNZEICHEN AUS DER URL LESEN
  // =========================================

  get licensePlate(): string {

    return (
      this.route.snapshot.paramMap.get(
        'licensePlate'
      ) ?? ''
    );
  }


  // =========================================
  // FAHRZEUG SUCHEN
  // =========================================

  get vehicle(): Vehicle | undefined {

    return this.vehicleService.findVehicle(
      this.licensePlate
    );
  }


  // =========================================
  // LÖSCHBESTÄTIGUNG ÖFFNEN
  // =========================================

  showDelete(): void {

    if (!this.canManageVehicle) {
      return;
    }

    this.errorMessage = '';

    this.showDeleteConfirmation = true;
  }


  // =========================================
  // LÖSCHBESTÄTIGUNG ABBRECHEN
  // =========================================

  cancelDelete(): void {

    if (this.isDeleting) {
      return;
    }

    this.showDeleteConfirmation = false;
  }


  // =========================================
  // DELETE - FAHRZEUG DAUERHAFT LÖSCHEN
  // =========================================

  async deleteVehicle(): Promise<void> {

    if (!this.canManageVehicle) {

      this.errorMessage =
        'You do not have permission to delete vehicles.';

      return;
    }

    if (this.isDeleting) {
      return;
    }

    const vehicle = this.vehicle;

    if (!vehicle) {

      this.errorMessage =
        'Vehicle not found.';

      return;
    }

    this.errorMessage = '';

    this.isDeleting = true;

    try {

      await this.vehicleService.deleteVehicle(
        vehicle
      );

      console.log(
        'Vehicle deleted successfully:',
        vehicle
      );

      this.showDeleteConfirmation = false;

      await this.router.navigate([
        '/vehicles'
      ]);

    } catch (error) {

      console.error(
        'Error deleting vehicle:',
        error
      );

      this.errorMessage =
        'Could not delete vehicle. Please try again.';

      window.alert(this.errorMessage);

    } finally {

      this.isDeleting = false;
    }
  }
}