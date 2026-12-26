import { inject } from '@angular/core';
import type { Routes } from '@angular/router';
import type { CanActivateFn } from '@angular/router';
import { pendingChangesGuard } from '@warehouse/shared';

import { MASTER_DATA_CONFIG } from '../../config';

const permissionGuard: CanActivateFn = (route, state) => inject(MASTER_DATA_CONFIG).permissionGuard(route, state);

export const ADJUSTMENT_REASONS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [permissionGuard],
    data: { permission: 'catalog.read' },
    loadComponent: () => import('./containers').then(m => m.AdjustmentReasons),
  },
  {
    path: 'create',
    canDeactivate: [pendingChangesGuard],
    canActivate: [permissionGuard],
    data: { permission: 'catalog.create', mode: 'create' },
    loadComponent: () => import('./containers').then(m => m.AdjustmentReasonEditor),
  },
  {
    path: ':id/edit',
    canDeactivate: [pendingChangesGuard],
    canActivate: [permissionGuard],
    data: { permission: 'catalog.edit', mode: 'edit' },
    loadComponent: () => import('./containers').then(m => m.AdjustmentReasonEditor),
  },
];
