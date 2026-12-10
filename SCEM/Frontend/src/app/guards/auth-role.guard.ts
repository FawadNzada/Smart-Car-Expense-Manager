import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import Keycloak from 'keycloak-js';

export const canActivateAuthRole: CanActivateFn =
  async (route, state) => {

    const keycloak = inject(Keycloak);
    const router = inject(Router);

    // =========================================
    // AUTHENTICATION
    // =========================================

    if (!keycloak.authenticated) {

      try {

        await keycloak.login({
          redirectUri: window.location.origin + state.url
        });

        return false;

      } catch (error) {

        console.error('Login failed:', error);

        return router.parseUrl('/home');

      }
    }

    // =========================================
    // AUTHORIZATION
    // =========================================

    const requiredRole = route.data['role'] ?? 'myUserRole';

    const hasUserRole = keycloak.hasResourceRole(
      'myUserRole',
      'myTestUI'
    );

    const hasRequiredRole = keycloak.hasResourceRole(
      requiredRole,
      'myTestUI'
    );

    if (!hasUserRole || !hasRequiredRole) {

      return router.parseUrl('/forbidden');

    }

    return true;

  };