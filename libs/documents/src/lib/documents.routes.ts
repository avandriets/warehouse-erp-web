import type { Routes } from '@angular/router';
import { pendingChangesGuard } from '@warehouse/shared';

export const DOCUMENT_ROUTES: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./containers').then(module => module.DocumentList) },
  {
    path: 'new',
    data: { mode: 'new' },
    canDeactivate: [pendingChangesGuard],
    loadComponent: () => import('./containers').then(module => module.DocumentEditor),
  },
  {
    path: ':id',
    data: { mode: 'edit' },
    canDeactivate: [pendingChangesGuard],
    loadComponent: () => import('./containers').then(module => module.DocumentEditor),
  },
];
