import { inject } from '@angular/core';
import { ACCESS_MANAGEMENT_ROUTES } from '@warehouse/access-management';
import { permissionGuard, WarehouseAuthService } from '@warehouse/auth';
import type { DocumentsConfig } from '@warehouse/documents';
import type { MasterDataConfig } from '@warehouse/master-data';

import { environment } from '../../environments/environment';
import type { LibraryMount } from '../types';

function documentMount(kind: 'stock-receipts' | 'stock-write-offs'): LibraryMount {
  return {
    id: kind,
    path: `documents/${kind}`,
    permission: 'inventory.read',
    loadChildren: () =>
      import('@warehouse/documents').then(module => [
        {
          path: '',
          data: { kind },
          providers: [
            {
              provide: module.DOCUMENTS_CONFIG,
              useFactory: (): DocumentsConfig => {
                const auth = inject(WarehouseAuthService);

                return { apiUrl: environment.auth.apiUrl, hasPermission: permission => auth.can(permission) };
              },
            },
          ],
          children: module.DOCUMENT_ROUTES,
        },
      ]),
  };
}

export const LIBRARY_MOUNTS: readonly LibraryMount[] = [
  documentMount('stock-receipts'),
  documentMount('stock-write-offs'),
  {
    id: 'profile-library',
    path: 'profile',
    loadChildren: () => import('@warehouse/profile').then(module => module.PROFILE_ROUTES),
  },
  {
    id: 'administration-library',
    path: 'administration',
    loadChildren: () => [
      {
        path: 'settings',
        canActivate: [permissionGuard],
        canActivateChild: [permissionGuard],
        data: { permission: 'settings.manage' },
        loadChildren: () => import('@warehouse/admin-settings').then(module => module.SETTINGS_ROUTES),
      },
      {
        path: '',
        canActivate: [permissionGuard],
        canActivateChild: [permissionGuard],
        data: { permission: 'users.manage' },
        children: ACCESS_MANAGEMENT_ROUTES,
      },
    ],
  },
  {
    id: 'master-data-library',
    path: 'master-data',
    loadChildren: () =>
      import('@warehouse/master-data').then(module => [
        {
          path: '',
          providers: [
            {
              provide: module.MASTER_DATA_CONFIG,
              useFactory: (): MasterDataConfig => {
                const auth = inject(WarehouseAuthService);

                return {
                  apiUrl: environment.auth.apiUrl,
                  hasPermission: permission => auth.can(permission),
                  permissionGuard,
                };
              },
            },
          ],
          children: module.MASTER_DATA_ROUTES,
        },
      ]),
  },
];
