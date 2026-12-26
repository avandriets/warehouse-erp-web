import { InjectionToken } from '@angular/core';

import type { DocumentsConfig } from '../types';

export const DOCUMENTS_CONFIG = new InjectionToken<DocumentsConfig>('Documents configuration');
