import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { DOCUMENTS_CONFIG } from '../../config';
import type { DocumentKind, DocumentPage, DocumentPayload, DocumentsQuery, StockDocument } from '../../types';

/** Stateless HTTP transport; document state and editing belong to withDocumentData. */
@Injectable()
export class DocumentsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(DOCUMENTS_CONFIG).apiUrl.replace(/\/$/, '')}/documents`;

  list(kind: DocumentKind, query: DocumentsQuery): Observable<DocumentPage> {
    return this.http.get<DocumentPage>(`${this.base}/${kind}`, {
      params: Object.fromEntries(Object.entries(query).filter(([, value]) => value !== '' && value !== undefined)),
    });
  }

  get(kind: DocumentKind, id: string): Observable<StockDocument> {
    return this.http.get<StockDocument>(`${this.base}/${kind}/${encodeURIComponent(id)}`);
  }

  save(kind: DocumentKind, payload: DocumentPayload, id?: string): Observable<StockDocument> {
    const collection = `${this.base}/${kind}`;

    return id
      ? this.http.put<StockDocument>(`${collection}/${encodeURIComponent(id)}`, payload)
      : this.http.post<StockDocument>(collection, payload);
  }
}
