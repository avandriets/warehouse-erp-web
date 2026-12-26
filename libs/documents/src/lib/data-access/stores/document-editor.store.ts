import { inject } from '@angular/core';
import { signalStore } from '@ngrx/signals';
import { apiError } from '@warehouse/shared';

import type {
  DocumentDraftTarget,
  DocumentIdentity,
  DocumentPayload,
  DocumentSaveRequest,
  StockDocument,
} from '../../types';
import { editableStockDocument } from '../../util';
import { withDocumentData } from '../features';
import { DocumentsApiService } from '../services';

export const DocumentEditorStore = signalStore(
  withDocumentData<StockDocument, DocumentIdentity, DocumentPayload, DocumentSaveRequest, DocumentDraftTarget>({
    toDraft: editableStockDocument,
    toSave: (payload, target) => ({ ...target, payload }),
    adapter: () => {
      const api = inject(DocumentsApiService);

      return {
        load: ({ kind, id }) => api.get(kind, id),
        save: ({ kind, id, payload }) => api.save(kind, payload, id),
      };
    },
    error: 'Could not load the document.',
    saveError: 'Could not save the document.',
    errorMessage: apiError,
  }),
);
