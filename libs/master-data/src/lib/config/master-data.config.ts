import { InjectionToken } from '@angular/core';

import type { MasterDataConfig } from '../types';

export const MASTER_DATA_CONFIG = new InjectionToken<MasterDataConfig>('Master data configuration');

/** Transport configuration reusable independently of directory routes and guards. */
export const MASTER_DATA_API_CONFIG = new InjectionToken<Pick<MasterDataConfig, 'apiUrl'>>(
  'Master data API configuration',
);
