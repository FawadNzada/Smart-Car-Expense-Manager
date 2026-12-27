import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  signal,
  ChangeDetectorRef
} from '@angular/core';

import { RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import Keycloak from 'keycloak-js';

import { ProfileService } from '../../services/profile.service';


interface FleetVehicle {
  name: string;
  brand: string;
  image: string;
}


@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css']
})
export class HomeComponent implements OnInit, OnDestroy {

  private readonly keycloak = inject(Keycloak);

  private readonly profileService = inject(ProfileService);

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5123';

  private destroyed = false;


  // ============================
  // AUTHENTICATION
  // ============================

  isAuthenticated = false;

  firstName = 'User';

  // Live statistics: null means no value has been loaded.
  readonly counts = signal<{
    vehicles: number | null;
    reservations: number | null;
    trips: number | null;
  }>({
    vehicles: null,
    reservations: null,
    trips: null
  });

  readonly statsLoading = signal(false);
  readonly statsError = signal(false);


  // ============================
  // VEHICLES
  // ============================

  readonly vehicles: FleetVehicle[] = [

    {
      name: 'Audi A4',
      brand: 'Audi',
      image: '/assets/images/vehicles/audi1.png'
    },
    {
      name: 'BMW 3 Series',
      brand: 'BMW',
      image: '/assets/images/vehicles/bmw1.png'
    },
    {
      name: 'Mercedes C-Class',
      brand: 'Mercedes',
      image: '/assets/images/vehicles/mercedes1.png'
    },
    {
      name: 'Volkswagen Golf',
      brand: 'Volkswagen',
      image: '/assets/images/vehicles/vw1.png'
    }

  ];


  // ============================
  // CAROUSEL VEHICLES
  // ============================

  readonly carouselVehicles: FleetVehicle[] = [
    ...this.vehicles,
    this.vehicles[0]
  ];


  // ============================
  // CAROUSEL SETTINGS
  // ============================

  readonly slideIndex = signal(0);

  readonly transitionEnabled = signal(true);

  private carouselTimer?: ReturnType<typeof setInterval>;

  private animationFrameId?: number;

  private resetFrameId?: number;


  get activeVehicle(): FleetVehicle {

    return this.vehicles[
      this.slideIndex() % this.vehicles.length
    ];

  }


  // ============================
  // INITIALIZATION
  // ============================

  async ngOnInit(): Promise<void> {

    this.startCarousel();

    this.isAuthenticated =
      Boolean(this.keycloak.authenticated);

    if (!this.isAuthenticated) {
      return;
    }

    this.loadNameFromToken();

    void this.loadHomeStatistics();
    await this.loadProfileName();

  }


  // ============================
  // LOAD LIVE STATISTICS
  // ============================
  private async loadHomeStatistics(): Promise<void> {
    this.statsLoading.set(true);
    this.statsError.set(false);

    try {
      const [vehicles, reservations, trips] =
        await Promise.all([
          this.loadCount('Vehicle'),
          this.loadCount('Reservation'),
          this.loadCount('Trip')
        ]);

      if (this.destroyed) return;

      this.counts.set({ vehicles, reservations, trips });
      this.statsError.set(
        vehicles === null ||
        reservations === null ||
        trips === null
      );
    } finally {
      if (!this.destroyed) {
        this.statsLoading.set(false);
      }
    }
  }

  private async loadCount(
    resource: 'Vehicle' | 'Reservation' | 'Trip'
  ): Promise<number | null> {
    try {
      const items = await firstValueFrom(
        this.http.get<unknown[]>(`${this.apiUrl}/${resource}`)
      );

      if (!Array.isArray(items)) {
        throw new Error('Expected an array.');
      }

      return items.length;
    } catch (error) {
      console.error(`Error loading home statistics: ${resource}`, error);
      return null;
    }
  }

  // ============================
  // KEYCLOAK TOKEN FALLBACK
  // ============================

  private loadNameFromToken(): void {

    const token = this.keycloak.tokenParsed;

    const givenName = token?.['given_name'];

    const fullName = token?.['name'];

    const username = token?.['preferred_username'];

    if (
      typeof givenName === 'string' &&
      givenName.trim()
    ) {

      this.firstName =
        givenName.trim();

    } else if (
      typeof fullName === 'string' &&
      fullName.trim()
    ) {

      this.firstName =
        this.extractFirstName(fullName);

    } else if (
      typeof username === 'string' &&
      username.trim()
    ) {

      this.firstName =
        this.extractFirstName(username);

    }

  }


  // ============================
  // LOAD PROFILE FROM BACKEND
  // ============================

  private async loadProfileName(): Promise<void> {

    try {

      const profile =
        await this.profileService.getProfile();

      if (this.destroyed) {
        return;
      }

      if (profile.firstName?.trim()) {

        this.firstName =
          profile.firstName.trim();

        this.cdr.markForCheck();

      }

    } catch (error) {

      console.warn(
        'SCEM profile could not be loaded. Using Keycloak fallback.',
        error
      );

      if (!this.destroyed) {
        await this.loadKeycloakProfile();
      }

    }

  }


  // ============================
  // KEYCLOAK PROFILE FALLBACK
  // ============================

  private async loadKeycloakProfile(): Promise<void> {

    try {

      const profile =
        await this.keycloak.loadUserProfile();

      if (this.destroyed) {
        return;
      }

      if (profile.firstName?.trim()) {

        this.firstName =
          profile.firstName.trim();

        this.cdr.markForCheck();

      }

    } catch (error) {

      console.warn(
        'Keycloak profile could not be loaded:',
        error
      );

    }

  }


  // ============================
  // CAROUSEL
  // ============================

  private startCarousel(): void {

    this.carouselTimer = setInterval(() => {

      this.nextSlide();

    }, 3000);

  }


  private nextSlide(): void {

    this.slideIndex.update(index => index + 1);

  }


  onSlideTransitionEnd(event: TransitionEvent): void {

    if (event.propertyName !== 'transform') {
      return;
    }

    if (
      this.slideIndex() ===
      this.vehicles.length
    ) {

      this.transitionEnabled.set(false);

      this.slideIndex.set(0);

      this.animationFrameId = requestAnimationFrame(() => {

        this.resetFrameId = requestAnimationFrame(() => {

          this.transitionEnabled.set(true);

        });

      });

    }

  }


  // ============================
  // USERNAME
  // ============================

  private extractFirstName(value: string): string {

    return (
      value.trim().split(/[\s_]+/)[0] ||
      'User'
    );

  }


  // ============================
  // KEYCLOAK
  // ============================

  login(): void {

    void this.keycloak.login();

  }


  register(): void {

    void this.keycloak.register();

  }


  logout(): void {

    void this.keycloak.logout();

  }


  // ============================
  // CLEANUP
  // ============================

  ngOnDestroy(): void {

    this.destroyed = true;

    if (this.carouselTimer) {

      clearInterval(this.carouselTimer);

    }

    if (this.animationFrameId !== undefined) {

      cancelAnimationFrame(this.animationFrameId);

    }

    if (this.resetFrameId !== undefined) {

      cancelAnimationFrame(this.resetFrameId);

    }

  }

}