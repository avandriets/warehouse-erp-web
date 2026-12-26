import type { FormArray, FormControl, FormGroup } from '@angular/forms';

import type { DocumentKind, DocumentPayload, DocumentsQuery, DocumentStatus } from './document';

export type DocumentLineForm = FormGroup<{
  id: FormControl<string>;
  product_id: FormControl<string | null>;
  quantity: FormControl<string>;
  unit_id: FormControl<string>;
  price: FormControl<string>;
}>;

export type DocumentForm = FormGroup<{
  document_date: FormControl<string>;
  warehouse_id: FormControl<string>;
  comment: FormControl<string>;
  reason_id: FormControl<string>;
  lines: FormArray<DocumentLineForm>;
}>;

export type DocumentFormValue = ReturnType<DocumentForm['getRawValue']>;

export type DocumentFiltersForm = FormGroup<{
  q: FormControl<string>;
  warehouse_id: FormControl<string>;
  status: FormControl<DocumentStatus | ''>;
  date_from: FormControl<string>;
  date_to: FormControl<string>;
}>;

export interface DocumentIdentity {
  kind: DocumentKind;
  id: string;
}

export interface DocumentListRequest {
  kind: DocumentKind;
  query: DocumentsQuery;
}

export interface DocumentSaveRequest {
  kind: DocumentKind;
  id?: string;
  payload: DocumentPayload;
}

export interface DocumentDraftTarget {
  kind: DocumentKind;
  id?: string;
}
