import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface UserProfile {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  profileImage: string | null;
  createdAt: string;
}

export interface UpdateProfile {
  firstName: string;
  lastName: string;
  phone: string | null;
  profileImage: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class ProfileService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    'http://localhost:5123/Profile';

  // =========================================
  // GET - PROFILDATEN LADEN
  // =========================================

  async getProfile(): Promise<UserProfile> {

    return firstValueFrom(
      this.http.get<UserProfile>(
        this.apiUrl
      )
    );
  }

  // =========================================
  // PUT - PROFILDATEN SPEICHERN
  // =========================================

  async updateProfile(
    profile: UpdateProfile
  ): Promise<UserProfile> {

    return firstValueFrom(
      this.http.put<UserProfile>(
        this.apiUrl,
        profile
      )
    );
  }
}