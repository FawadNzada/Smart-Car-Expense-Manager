import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import Keycloak from 'keycloak-js';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.css']
})
export class AdminComponent {

  private readonly keycloak = inject(Keycloak);

  get adminName(): string {

    const token = this.keycloak.tokenParsed;

    return token?.['given_name']
      || token?.['preferred_username']
      || 'Administrator';
  }
}