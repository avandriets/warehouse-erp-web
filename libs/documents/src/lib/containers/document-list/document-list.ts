import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { PageEvent } from '@angular/material/paginator';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MASTER_DATA_API_CONFIG, WarehousesApiService, WarehousesStore } from '@warehouse/master-data';
import { PageLayout, UIStateContainerComponent } from '@warehouse/shared';
import type { Observable } from 'rxjs';
import { EMPTY, switchMap } from 'rxjs';

import { DocumentFilters, DocumentTable } from '../../components';
import { DOCUMENTS_CONFIG } from '../../config';
import { DocumentsApiService } from '../../data-access/services';
import { DocumentListStore } from '../../data-access/stores';
import type { DocumentKind, DocumentPage, DocumentsQuery, DocumentStatus } from '../../types';
import { dateFilter, documentDateRangeValidator } from '../../util';

@Component({
  selector: 'erp-document-list',
  imports: [
    PageLayout,
    UIStateContainerComponent,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    DocumentFilters,
    DocumentTable,
  ],
  providers: [
    DocumentsApiService,
    DocumentListStore,
    WarehousesApiService,
    WarehousesStore,
    { provide: MASTER_DATA_API_CONFIG, useFactory: () => inject(DOCUMENTS_CONFIG) },
  ],
  templateUrl: './document-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentList {
  private readonly config = inject(DOCUMENTS_CONFIG);
  private readonly store = inject(DocumentListStore);
  private readonly warehousesStore = inject(WarehousesStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly kind = this.route.snapshot.data['kind'] as DocumentKind;
  readonly title = this.kind === 'stock-receipts' ? 'Stock capitalization' : 'Stock write-offs';
  readonly canCreate = this.config.hasPermission('inventory.document.create');
  readonly rows = this.store.rows;
  readonly total = this.store.total;
  readonly loading = this.store.loading;
  readonly error = this.store.error;
  readonly warehouses = this.warehousesStore.entities;
  readonly referenceState = this.warehousesStore.entityState;
  readonly filtersExpanded = signal(false);
  readonly appliedFilters = signal<DocumentsQuery | null>(null);
  readonly hasFilters = computed(() => {
    const query = this.appliedFilters();

    return !!(query?.q || query?.status || query?.warehouse_id || query?.date_from || query?.date_to);
  });
  readonly hasAdvancedFilters = computed(() => {
    const query = this.appliedFilters();

    return !!(query?.warehouse_id || query?.date_from || query?.date_to);
  });
  readonly emptyTitle = computed(() =>
    this.total() > 0
      ? 'No documents on this page'
      : this.hasFilters()
        ? 'No matching documents'
        : this.kind === 'stock-receipts'
          ? 'No capitalization documents yet'
          : 'No write-off documents yet',
  );
  readonly emptyDescription = computed(() =>
    this.total() > 0
      ? 'Use the paginator to return to an earlier page.'
      : this.hasFilters()
        ? 'Change or reset the filters.'
        : 'Create a document to record opening stock or an inventory correction.',
  );
  readonly limit = signal(50);
  readonly offset = signal(0);
  readonly state = this.store.requestState;
  readonly filters = new FormGroup(
    {
      q: new FormControl('', { nonNullable: true }),
      warehouse_id: new FormControl('', { nonNullable: true }),
      status: new FormControl<DocumentStatus | ''>('', { nonNullable: true }),
      date_from: new FormControl('', { nonNullable: true }),
      date_to: new FormControl('', { nonNullable: true }),
    },
    { validators: documentDateRangeValidator },
  );

  constructor() {
    this.loadReferences();
    this.route.queryParamMap
      .pipe(
        switchMap(params => {
          const size = Number(params.get('limit') ?? 50);
          const start = Number(params.get('offset') ?? 0);
          this.limit.set(Number.isInteger(size) && size >= 1 && size <= 100 ? size : 50);
          this.offset.set(Number.isInteger(start) && start >= 0 ? start : 0);
          const status = params.get('status');
          this.filters.reset({
            q: params.get('q') ?? '',
            warehouse_id: params.get('warehouse_id') ?? '',
            status: status === 'DRAFT' || status === 'POSTED' ? status : '',
            date_from: dateFilter(params.get('date_from')),
            date_to: dateFilter(params.get('date_to')),
          });

          if (
            this.filters.controls.warehouse_id.value ||
            this.filters.controls.date_from.value ||
            this.filters.controls.date_to.value
          ) {
            this.filtersExpanded.set(true);
          }

          return this.request();
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  loadReferences(): void {
    if ((!this.warehousesStore.loaded() || this.warehousesStore.error()) && !this.warehousesStore.loading()) {
      this.warehousesStore.loadAll({ limit: 100, offset: 0 }).subscribe();
    }
  }

  resetFilters(): void {
    this.filters.reset({ q: '', warehouse_id: '', status: '', date_from: '', date_to: '' });
    this.apply();
  }

  apply(): void {
    const values = this.filters.getRawValue();
    if (this.filters.invalid) {
      this.filters.markAllAsTouched();

      return;
    }

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value || null])),
        limit: this.limit(),
        offset: 0,
      },
    });
  }

  page(event: PageEvent): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: { limit: event.pageSize, offset: event.pageIndex * event.pageSize },
    });
  }

  retry(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: { refresh: Date.now() },
    });
  }

  private request(): Observable<DocumentPage> {
    if (this.filters.invalid) {
      this.filters.markAllAsTouched();

      return EMPTY;
    }

    this.store.reset();
    const values = this.filters.getRawValue();
    const query: DocumentsQuery = {
      ...values,
      status: values.status || undefined,
      date_from: values.date_from ? new Date(`${values.date_from}T00:00:00`).toISOString() : undefined,
      date_to: values.date_to ? new Date(`${values.date_to}T23:59:59`).toISOString() : undefined,
      limit: this.limit(),
      offset: this.offset(),
    };

    this.appliedFilters.set(query);

    return this.store.load({ kind: this.kind, query });
  }
}
