import { Component, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import Keycloak from 'keycloak-js';

import { Group, GroupMember, GroupService } from '../../services/group.service';
import { VehicleService } from '../../services/vehicle.service';

@Component({
  selector: 'app-group-details',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './group-details.component.html',
  styleUrls: ['./group-details.component.css'],
  // Ergänzungen für das Mitgliederformular, ohne die vorhandene CSS-Datei zu ändern.
  styles: [`
    .member-add-form {
      display: flex;
      align-items: stretch;
      gap: 9px;
      padding: 15px 18px;
      border-bottom: 1px solid rgba(255,255,255,.07);
    }
    .member-email-input {
      min-width: 0;
      flex: 1;
      padding: 12px;
      border: 1px solid rgba(224,170,54,.22);
      border-radius: 8px;
      outline: 0;
      background: #111516;
      color: #f2f2f2;
      font: inherit;
      font-size: 12px;
    }
    .member-email-input:focus { border-color: #d9a83b; }
    .member-add-btn {
      padding: 0 15px;
      min-height: 42px;
      border: 0;
      border-radius: 8px;
      background: linear-gradient(135deg,#f2c354,#bd7e16);
      color: #14100a;
      font: inherit;
      font-size: 11px;
      font-weight: 800;
      cursor: pointer;
    }
    .member-add-btn:disabled { opacity: .5; cursor: not-allowed; }
    .member-remove-btn {
      flex: 0 0 auto;
      padding: 8px 10px;
      border: 1px solid rgba(239,68,68,.25);
      border-radius: 8px;
      background: rgba(239,68,68,.08);
      color: #ef7777;
      font: inherit;
      font-size: 10px;
      font-weight: 700;
      cursor: pointer;
    }
    .member-remove-btn:disabled { opacity: .5; cursor: not-allowed; }
    .member-message { margin: 10px 18px; font-size: 11px; line-height: 1.5; }
    .member-message.error { color: #ff8989; }
    .member-message.success { color: #8ad4a3; }
    .member-note { margin: 12px 18px; color: #81888b; font-size: 10px; }
    .member-info span { overflow-wrap: anywhere; }
    @media (max-width: 620px) {
      .member-add-form { flex-direction: column; }
      .member-add-btn { min-height: 42px; }
    }
  `]
})
export class GroupDetailsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly groupService = inject(GroupService);
  private readonly vehicleService = inject(VehicleService);
  private readonly keycloak = inject(Keycloak);

  // Die E-Mail des angemeldeten Keycloak-Benutzers ermitteln.
  // Ohne sichere Zuordnung bleiben Verwaltungsaktionen ausgeblendet.
  private currentUserEmail = (this.keycloak.tokenParsed?.['email'] ?? '')
    .trim().toLowerCase();

  constructor() {
    // Fallback, falls der E-Mail-Claim nicht im Token enthalten ist.
    if (!this.currentUserEmail && this.keycloak.authenticated) {
      void this.keycloak.loadUserProfile().then(profile => {
        this.currentUserEmail = (profile.email ?? '').trim().toLowerCase();
      }).catch(() => {
        // Keine Freigabe von Owner-Funktionen ohne bestätigte Identität.
      });
    }
  }

  showDeleteModal = false;
  isDeleting = false;
  errorMessage = '';

  memberEmail = '';
  isAddingMember = false;
  removingMemberId: number | null = null;
  memberError = '';
  memberSuccess = '';

  get group(): Group | undefined {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    return this.groupService.findGroup(id);
  }

  // Nur der tatsächliche Gruppenbesitzer darf Verwaltungsaktionen sehen.
  get canManageGroup(): boolean {
    const email = this.currentUserEmail;
    const members = this.group?.memberDetails ?? [];

    if (!email) return false;

    return members.some(member =>
      member.isOwner === true &&
      (member.email ?? '').trim().toLowerCase() === email
    );
  }

  get assignedVehicles() {
    const group = this.group;
    if (!group) return [];

    return this.vehicleService.vehicles.filter(vehicle =>
      group.vehicleLicensePlates.some(plate =>
        plate.toLowerCase() === vehicle.licensePlate.toLowerCase()
      )
    );
  }

  memberName(member: GroupMember): string {
    return [member.firstName, member.lastName].filter(Boolean).join(' ').trim()
      || member.email;
  }

  async addMember(): Promise<void> {
    if (!this.canManageGroup) {
      this.memberError = 'Only the group owner can manage members.';
      return;
    }
    if (this.isAddingMember) return;
    const group = this.group;
    const email = this.memberEmail.trim();
    if (!group) return;

    this.memberError = '';
    this.memberSuccess = '';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.memberError = 'Please enter a valid email address.';
      return;
    }

    this.isAddingMember = true;
    try {
      await this.groupService.addMemberInBackend(group, email);
      await this.groupService.loadMembersInBackend(group);
      this.memberEmail = '';
      this.memberSuccess = 'Member added successfully.';
    } catch (error) {
      console.error('Could not add group member:', error);
      this.memberError = this.memberErrorText(error, 'Could not add member.');
    } finally {
      this.isAddingMember = false;
    }
  }

  async removeMember(member: GroupMember): Promise<void> {
    const group = this.group;
    if (!this.canManageGroup || !group || member.isOwner || this.removingMemberId !== null) return;

    if (!window.confirm(`Remove ${this.memberName(member)} from the group?`)) return;

    this.memberError = '';
    this.memberSuccess = '';
    this.removingMemberId = member.userId;

    try {
      await this.groupService.removeMemberInBackend(group, member.userId);
      await this.groupService.loadMembersInBackend(group);
      this.memberSuccess = 'Member removed successfully.';
    } catch (error) {
      console.error('Could not remove group member:', error);
      this.memberError = this.memberErrorText(error, 'Could not remove member.');
    } finally {
      this.removingMemberId = null;
    }
  }

  private memberErrorText(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'Backend unavailable. Please start the API.';
      if (error.status === 403) return 'Only the group owner can manage members.';
      if (error.status === 409) return 'This person is already a member of the group.';
      if (error.status === 404) {
        return 'User not found in SCEM, group not found or no permission. ' +
          'The other person must register and use SCEM first.';
      }
    }
    return fallback;
  }

  async deleteGroup(): Promise<void> {
    if (!this.canManageGroup) {
      this.showDeleteModal = false;
      this.errorMessage = 'Only the group owner can delete this group.';
      return;
    }
    if (this.isDeleting) return;

    const group = this.group;
    if (!group) {
      this.errorMessage = 'Group not found.';
      return;
    }

    this.isDeleting = true;
    this.errorMessage = '';
    try {
      await this.groupService.deleteGroupInBackend(group);
      this.showDeleteModal = false;
      await this.router.navigate(['/groups']);
    } catch (error) {
      console.error('Error deleting group:', error);
      this.errorMessage = 'Could not delete group. Please try again.';
      alert(this.errorMessage);
    } finally {
      this.isDeleting = false;
    }
  }

  initials(name: string): string {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }
}
