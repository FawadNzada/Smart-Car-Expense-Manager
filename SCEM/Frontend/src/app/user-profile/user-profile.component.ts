import { Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { isPlatformBrowser } from '@angular/common';
import Keycloak from 'keycloak-js';

import { TripService } from '../../services/trip.service';
import { ExpenseService } from '../../services/expense.service';
import { ReservationService } from '../../services/reservation.service';
import { VehicleService } from '../../services/vehicle.service';
import { Group, GroupService } from '../../services/group.service';
import { ProfileService, UserProfile } from '../../services/profile.service';

interface ProfileActivity {
  icon: string;
  title: string;
  subtitle: string;
  type: string;
  when: string;
  timestamp: number;
}

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './user-profile.component.html',
  styleUrls: ['./user-profile.component.css']
})
export class UserProfileComponent implements OnInit {

  private readonly platformId = inject(PLATFORM_ID);
  private readonly keycloak = inject(Keycloak);

  private readonly tripService = inject(TripService);
  private readonly expenseService = inject(ExpenseService);
  private readonly reservationService = inject(ReservationService);
  private readonly vehicleService = inject(VehicleService);
  private readonly groupService = inject(GroupService);
  private readonly profileService = inject(ProfileService);

  private get storagePrefix(): string | null {
    const subject = this.keycloak.subject ?? this.keycloak.tokenParsed?.sub;
    return subject ? `scem-profile:${subject}` : null;
  }

  // No sample names, emails, phone numbers or fabricated registration dates.
  private activityIdentity = '';

  profileId: number | null = null;
  firstName = '';
  lastName = '';
  profileImage: string | null = null;
  editFirstName = '';
  editLastName = '';
  editProfileImage: string | null = null;
  isSaving = false;
  isReadingImage = false;
  imageError = '';
  private imageReadVersion = 0;
  name = 'Loading...';
  email = '—';
  phone = '';
  role = '—';
  memberSince = 'Not available';

  editPhone = '';
  editMode = false;
  errorMessage = '';
  profileLoadError = '';
  isProfileLoading = true;

  notificationsEnabled = true;
  darkModeEnabled = true;

  // Kept for compatibility with the existing profile template.
  showLeaveGroupModal = false;

  /* =========================
     KEYCLOAK ACCOUNT
     ========================= */

  async ngOnInit(): Promise<void> {
    if (!this.keycloak.authenticated) {
      this.name = 'Not signed in';
      this.profileLoadError = 'Please sign in to see your account details.';
      this.isProfileLoading = false;
      return;
    }

    const realmRoles = this.keycloak.realmAccess?.roles ?? [];
    const clientRoles = Object.values(this.keycloak.resourceAccess ?? {})
      .flatMap(access => access.roles ?? []);
    this.role = [...realmRoles, ...clientRoles].includes('AdminUser') ? 'Admin' : 'User';
    this.loadPreferences();
    try {
      this.applyProfile(await this.profileService.getProfile());
      this.expenseService.loadExpenses();
    } catch {
      this.name = 'Profile unavailable';
      this.profileLoadError = 'Could not load your profile. Please sign in again or try later.';
    } finally {
      this.isProfileLoading = false;
    }
  }

  private applyProfile(profile: UserProfile): void {
    this.profileId = profile.id;
    this.firstName = profile.firstName;
    this.lastName = profile.lastName;
    this.name = `${profile.firstName} ${profile.lastName}`.trim();
    this.activityIdentity = this.name;
    this.email = profile.email;
    this.phone = profile.phone ?? '';
    this.profileImage = profile.profileImage;
    const date = new Date(profile.createdAt);
    this.memberSince = Number.isNaN(date.getTime()) ? 'Not available' :
      new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
  }

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private belongsToCurrentUser(person: string): boolean {
    const target = person.trim().toLocaleLowerCase();
    const fullName = this.activityIdentity.trim().toLocaleLowerCase();
    if (!target || !fullName) return false;

    // API uses full names; older records may contain only a first name.
    return target === fullName ||
      (!target.includes(' ') && target === fullName.split(/\s+/)[0]);
  }

  /* =========================
     INITIALS
     ========================= */

  initials(): string {

    const parts =
      this.name
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    if (!parts.length) {
      return '?';
    }

    if (parts.length === 1) {
      return parts[0][0].toUpperCase();
    }

    return (
      parts[0][0]
      +
      parts[parts.length - 1][0]
    ).toUpperCase();
  }


  /* =========================
     EDIT PROFILE
     ========================= */

  startEditing(): void {
    if (this.profileId === null || this.isSaving) return;
    this.errorMessage = '';
    this.imageError = '';
    this.editFirstName = this.firstName;
    this.editLastName = this.lastName;
    this.editPhone = this.phone;
    this.editProfileImage = this.profileImage;
    this.editMode = true;
  }

  cancelEditing(): void {
    if (this.isSaving) return;
    this.imageReadVersion++;
    this.isReadingImage = false;
    this.errorMessage = '';
    this.imageError = '';
    this.editMode = false;
  }

  async onProfileImageSelected(event: Event): Promise<void> {
    if (!this.editMode || this.isSaving) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    const version = ++this.imageReadVersion;
    this.isReadingImage = false;
    this.imageError = '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.imageError = 'Choose a JPEG, PNG or WebP image.';
      return;
    }
    if (file.size > 1000000) {
      this.imageError = 'Image must be at most 1 MB.';
      return;
    }
    this.isReadingImage = true;
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string'
          ? resolve(reader.result) : reject(new Error('Invalid image'));
        reader.onerror = () => reject(new Error('Cannot read image'));
        reader.readAsDataURL(file);
      });
      await new Promise<void>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Invalid image'));
        image.src = data;
      });
      if (version === this.imageReadVersion && this.editMode) this.editProfileImage = data;
    } catch {
      if (version === this.imageReadVersion) this.imageError = 'Could not read the selected image.';
    } finally {
      if (version === this.imageReadVersion) this.isReadingImage = false;
    }
  }

  removeProfileImage(): void {
    if (this.isSaving) return;
    this.imageReadVersion++;
    this.isReadingImage = false;
    this.imageError = '';
    this.editProfileImage = null;
  }

  async saveProfile(): Promise<void> {
    if (this.isSaving || this.isReadingImage || this.profileId === null || this.imageError) return;
    const firstName = this.editFirstName.trim();
    const lastName = this.editLastName.trim();
    const phone = this.editPhone.trim();
    this.errorMessage = '';
    if (!firstName || !lastName || firstName.length > 256 || lastName.length > 256) {
      this.errorMessage = 'First and last names are required (max. 256 characters each).';
      return;
    }
    if (phone.length > 40 || (phone && !/^[+0-9() .-]+$/.test(phone))) {
      this.errorMessage = 'Please enter a valid phone number (max. 40 characters).';
      return;
    }
    this.isSaving = true;
    try {
      const updated = await this.profileService.updateProfile({
        firstName, lastName, phone: phone || null,
        profileImage: this.editProfileImage
      });
      this.applyProfile(updated);
      this.editMode = false;
      this.expenseService.loadExpenses();
    } catch {
      this.errorMessage = 'Could not save your profile. Please try again.';
    } finally {
      this.isSaving = false;
    }
  }

  /* =========================
     NOTIFICATIONS
     ========================= */

  toggleNotifications(): void {

    this.notificationsEnabled =
      !this.notificationsEnabled;

    this.savePreferences();
  }


  /* =========================
     DARK MODE PREFERENCE
     ========================= */

  toggleDarkMode(): void {

    this.darkModeEnabled =
      !this.darkModeEnabled;

    this.savePreferences();
  }


  private savePreferences(): void {
    const prefix = this.storagePrefix;
    if (!this.isBrowser || !prefix) return;
    localStorage.setItem(`${prefix}:notifications`, String(this.notificationsEnabled));
    localStorage.setItem(`${prefix}:dark-mode`, String(this.darkModeEnabled));
  }

  private loadPreferences(): void {
    const prefix = this.storagePrefix;
    if (!this.isBrowser || !prefix) return;
    const notifications = localStorage.getItem(`${prefix}:notifications`);
    const darkMode = localStorage.getItem(`${prefix}:dark-mode`);
    if (notifications !== null) this.notificationsEnabled = notifications === 'true';
    if (darkMode !== null) this.darkModeEnabled = darkMode === 'true';
  }

  /* =========================
     GROUP MEMBERSHIP
     ========================= */

  get userGroups(): Group[] {

    return this.groupService.groups
      .filter(group =>
        group.members.some(member =>
          this.belongsToCurrentUser(
            member
          )
        )
      );
  }


  get currentGroup(): Group | null {

    /*
     * Prefer a group the user does not own,
     * so "Leave Group" is actually meaningful.
     */

    const leaveableGroup =
      this.userGroups.find(group =>
        !this.belongsToCurrentUser(
          group.owner
        )
      );


    return (
      leaveableGroup
      ??
      this.userGroups[0]
      ??
      null
    );
  }


  get currentGroupMemberCount(): number {

    return (
      this.currentGroup?.members.length
      ?? 0
    );
  }


  get currentUserOwnsGroup(): boolean {

    const group =
      this.currentGroup;

    if (!group) {
      return false;
    }


    return this.belongsToCurrentUser(
      group.owner
    );
  }


  openLeaveGroupModal(): void {

    if (
      !this.currentGroup
      ||
      this.currentUserOwnsGroup
    ) {
      return;
    }


    this.showLeaveGroupModal = true;
  }


  cancelLeaveGroup(): void {

    this.showLeaveGroupModal = false;
  }


  confirmLeaveGroup(): void {
    // Do not fake a database update by mutating a front-end array.
    this.showLeaveGroupModal = false;
    this.errorMessage = 'Leaving a group will be available after the membership API is connected.';
  }

  /* =========================
     TOTAL TRIPS
     ========================= */

  get totalTrips(): number {

    return this.tripService.trips
      .filter(trip =>
        this.belongsToCurrentUser(
          trip.driver
        )
      )
      .length;
  }


  /* =========================
     EXPENSES
     ========================= */

  get totalExpensesPaid(): number {

    return this.expenseService.expenses
      .filter(expense =>
        this.belongsToCurrentUser(
          expense.paidBy
        )
      )
      .reduce(
        (sum, expense) =>
          sum + expense.amount,
        0
      );
  }


  get totalExpensesPaidFormatted(): string {

    return this.money(
      this.totalExpensesPaid
    );
  }


  /* =========================
     RESERVATIONS
     ========================= */

  get totalReservations(): number {

    return this.reservationService
      .reservations
      .filter(reservation =>
        this.belongsToCurrentUser(
          reservation.driver
        )
      )
      .length;
  }


  /* =========================
     VEHICLES USED
     ========================= */

  get vehiclesUsed(): number {

    const licensePlates =
      new Set<string>();


    for (
      const trip
      of this.tripService.trips
    ) {

      if (
        !this.belongsToCurrentUser(
          trip.driver
        )
      ) {
        continue;
      }


      const vehicleExists =
        this.vehicleService.vehicles
          .some(vehicle =>
            vehicle.licensePlate
              .toLowerCase()
            ===
            trip.licensePlate
              .toLowerCase()
          );


      if (vehicleExists) {

        licensePlates.add(
          trip.licensePlate
            .toLowerCase()
        );
      }
    }


    return licensePlates.size;
  }


  /* =========================
     RECENT ACTIVITY
     ========================= */

  get recentActivity():
    ProfileActivity | null {

    const activities:
      ProfileActivity[] = [];


    for (
      const trip
      of this.tripService.trips
    ) {

      if (
        !this.belongsToCurrentUser(
          trip.driver
        )
      ) {
        continue;
      }


      activities.push({

        icon: '🚗',

        title:
          trip.vehicleName,

        subtitle:
          `${trip.startLocation} → ${trip.destination}`,

        type:
          `Trip ${trip.status}`,

        when:
          this.displayDate(
            trip.date
          ),

        timestamp:
          this.timestamp(
            trip.date,
            trip.endTime
            || trip.startTime
          )
      });
    }


    for (
      const reservation
      of this.reservationService
        .reservations
    ) {

      if (
        !this.belongsToCurrentUser(
          reservation.driver
        )
      ) {
        continue;
      }


      activities.push({

        icon: '📅',

        title:
          reservation.vehicleName,

        subtitle:
          `${reservation.startTime} - ${reservation.endTime}`,

        type:
          `Reservation ${reservation.status}`,

        when:
          this.displayDate(
            reservation.date
          ),

        timestamp:
          this.timestamp(
            reservation.date,
            reservation.startTime
          )
      });
    }


    for (
      const expense
      of this.expenseService.expenses
    ) {

      if (
        !this.belongsToCurrentUser(
          expense.paidBy
        )
      ) {
        continue;
      }


      activities.push({

        icon: '€',

        title:
          expense.vehicleName,

        subtitle:
          `${expense.category} · ${this.money(expense.amount)}`,

        type:
          'Expense recorded',

        when:
          this.displayDate(
            expense.date
          ),

        timestamp:
          this.timestamp(
            expense.date,
            '12:00'
          )
      });
    }


    if (!activities.length) {
      return null;
    }


    activities.sort(
      (a, b) =>
        b.timestamp
        -
        a.timestamp
    );


    return activities[0];
  }


  /* =========================
     HELPERS
     ========================= */

  money(value: number): string {

    return new Intl.NumberFormat(
      'de-AT',
      {
        style: 'currency',
        currency: 'EUR'
      }
    ).format(value);
  }


  private timestamp(
    date: string,
    time = '12:00'
  ): number {

    return new Date(
      `${date}T${time}:00`
    ).getTime();
  }


  private displayDate(
    date: string
  ): string {

    const today =
      this.localDateString(
        new Date()
      );


    const yesterdayDate =
      new Date();

    yesterdayDate.setDate(
      yesterdayDate.getDate() - 1
    );


    const yesterday =
      this.localDateString(
        yesterdayDate
      );


    if (date === today) {
      return 'Today';
    }

    if (date === yesterday) {
      return 'Yesterday';
    }


    return new Intl.DateTimeFormat(
      'en-GB',
      {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }
    ).format(
      new Date(
        `${date}T12:00:00`
      )
    );
  }


  private localDateString(
    date: Date
  ): string {

    const year =
      date.getFullYear();

    const month =
      String(
        date.getMonth() + 1
      ).padStart(2, '0');

    const day =
      String(
        date.getDate()
      ).padStart(2, '0');


    return `${year}-${month}-${day}`;
  }
}
