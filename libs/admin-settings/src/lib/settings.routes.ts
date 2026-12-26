import type { Routes } from '@angular/router';
import { pendingChangesGuard } from '@warehouse/shared';

export const SETTINGS_ROUTES: Routes = [
  {
    path: '',
    canDeactivate: [pendingChangesGuard],
    title: 'Settings · Warehouse ERP',
    loadComponent: () => import('./containers').then(module => module.AdminSettings),
  },
];
