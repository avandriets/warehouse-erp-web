import type { Routes } from '@angular/router';
import { pendingChangesGuard } from '@warehouse/shared';

export const PROFILE_ROUTES: Routes = [
  {
    path: '',
    canDeactivate: [pendingChangesGuard],
    title: 'My profile · Warehouse ERP',
    loadComponent: () => import('./containers').then(module => module.ProfileComponent),
  },
];
