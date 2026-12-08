import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import Keycloak from 'keycloak-js';

export const canActivateAuthRole: CanActivateFn = (route) => {

  const keycloak = inject(Keycloak);
  const router = inject(Router);

  const requiredRole = route.data['role'];

  if (!keycloak.authenticated || !requiredRole) {
    return router.parseUrl('/forbidden');
  }

  const hasRole = keycloak.hasResourceRole(
    requiredRole,
    'myTestUI'
  );

  if (!hasRole) {
    return router.parseUrl('/forbidden');
  }

  return true;
};
