import { computed, inject } from '@angular/core';
import { signalStore, withComputed } from '@ngrx/signals';
import { apiError, withRequestData } from '@warehouse/shared';

import type { DocumentListRequest, DocumentPage } from '../../types';
import { DocumentsApiService } from '../services';

export const DocumentListStore = signalStore(
  withRequestData<DocumentPage, DocumentListRequest>({
    adapter: () => {
      const api = inject(DocumentsApiService);

      return { load: ({ kind, query }) => api.list(kind, query) };
    },
    error: 'Could not load documents.',
    errorMessage: apiError,
    isEmpty: page => page.items.length === 0,
  }),
  withComputed(store => ({
    rows: computed(() => store.data()?.items ?? []),
    total: computed(() => store.data()?.total ?? 0),
  })),
);
