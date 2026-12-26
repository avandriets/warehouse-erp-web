import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AdjustmentReasonsApiService,
  AdjustmentReasonsStore,
  MASTER_DATA_API_CONFIG,
  ProductsApiService,
  ProductsStore,
  UnitsApiService,
  UnitsStore,
  WarehousesApiService,
  WarehousesStore,
} from '@warehouse/master-data';
import { combineUIStates, confirmUnsavedChanges, PageLayout, UIStateContainerComponent } from '@warehouse/shared';
import type { Observable } from 'rxjs';
import { debounceTime, distinctUntilChanged, finalize, skip, switchMap } from 'rxjs';

import { DocumentHeaderFields, DocumentLinesEditor } from '../../components';
import { DOCUMENTS_CONFIG } from '../../config';
import { DocumentsApiService } from '../../data-access/services';
import { DocumentEditorStore } from '../../data-access/stores';
import type { DocumentKind, StockDocument } from '../../types';
import { createDocumentForm, createDocumentLine, documentDraftError, documentPayload, localDateTime } from '../../util';

@Component({
  selector: 'erp-document-editor',
  imports: [
    DatePipe,
    PageLayout,
    UIStateContainerComponent,
    ReactiveFormsModule,
    RouterLink,
    MatIconModule,
    MatTooltipModule,
    MatButtonModule,
    DocumentHeaderFields,
    DocumentLinesEditor,
  ],
  providers: [
    DocumentsApiService,
    DocumentEditorStore,
    WarehousesApiService,
    WarehousesStore,
    ProductsApiService,
    ProductsStore,
    UnitsApiService,
    UnitsStore,
    AdjustmentReasonsApiService,
    AdjustmentReasonsStore,
    { provide: MASTER_DATA_API_CONFIG, useFactory: () => inject(DOCUMENTS_CONFIG) },
  ],
  templateUrl: './document-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentEditor {
  private readonly config = inject(DOCUMENTS_CONFIG);
  private readonly store = inject(DocumentEditorStore);
  private readonly warehouses = inject(WarehousesStore);
  private readonly products = inject(ProductsStore);
  private readonly units = inject(UnitsStore);
  private readonly reasons = inject(AdjustmentReasonsStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly createId = crypto.randomUUID();

  readonly kind = this.route.snapshot.data['kind'] as DocumentKind;
  readonly writeOff = this.kind === 'stock-write-offs';
  readonly editing = this.route.snapshot.data['mode'] === 'edit';
  readonly title = this.writeOff ? 'Stock write-off' : 'Stock capitalization';
  readonly record = this.store.data;
  readonly loading = this.store.loading;
  readonly saving = this.store.saving;
  readonly error = this.store.actionError;
  readonly loadError = this.store.error;
  readonly productQuery = signal('');
  readonly productOptions = this.products.searchResults;
  readonly references = computed(() => ({
    warehouses: this.warehouses.entities(),
    products: this.products.entities(),
    units: this.units.entities(),
    reasons: this.writeOff ? this.reasons.entities() : [],
  }));
  readonly referenceState = computed(() =>
    combineUIStates(
      this.warehouses.entityState(),
      this.products.referenceState(),
      this.units.entityState(),
      ...(this.writeOff ? [this.reasons.entityState()] : []),
    ),
  );
  readonly referencesReady = computed(() => {
    const state = this.referenceState();

    return state.resolved && !state.pending && !state.rejected;
  });
  readonly canSave = computed(
    () =>
      this.config.hasPermission(this.editing ? 'inventory.document.edit' : 'inventory.document.create') &&
      (!this.editing || this.record()?.header.status === 'DRAFT'),
  );
  readonly state = this.store.state;
  readonly form = createDocumentForm(this.writeOff);

  constructor() {
    if (!this.editing) {
      this.store.initializeDraft(documentPayload(this.form.getRawValue(), this.writeOff, this.createId, true));
    }
    toObservable(this.productQuery)
      .pipe(
        skip(1),
        debounceTime(300),
        distinctUntilChanged(),
        switchMap(query => this.products.searchProducts(query)),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.loadReferences();
    this.route.paramMap
      .pipe(
        distinctUntilChanged((previous, current) => previous.get('id') === current.get('id')),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.load());
    this.applyFormLocks();
  }

  get id(): string | null {
    return this.route.snapshot.paramMap.get('id');
  }

  load(): void {
    if (!this.editing || !this.id || this.saving()) {
      return;
    }

    this.store.retrieve({ kind: this.kind, id: this.id }).subscribe(record => this.fill(record));
  }

  loadReferences(): void {
    if ((!this.products.loaded() || this.products.error()) && !this.products.loading()) {
      this.products.searchProducts(this.productQuery()).subscribe();
    }
    this.products.retryRetainedProducts();
    const stores = [this.warehouses, this.units, ...(this.writeOff ? [this.reasons] : [])];
    for (const store of stores) {
      if ((!store.loaded() || store.error()) && !store.loading()) {
        const request: Observable<unknown> = store.loadAll({ limit: 100, offset: 0 });
        request.subscribe();
      }
    }
  }

  dismissActionError(): void {
    this.store.dismissActionError();
  }

  addLine(): void {
    if (!this.canSave() || this.saving()) {
      return;
    }

    const line = createDocumentLine();
    this.form.controls.lines.push(line);
    this.form.markAsDirty();
  }

  removeLine(index: number): void {
    if (!this.canSave() || this.saving()) {
      return;
    }

    this.form.controls.lines.removeAt(index);
    this.retainProducts();
    this.form.markAsDirty();
  }

  selectProduct(index: number): void {
    const line = this.form.controls.lines.at(index);
    line.controls.unit_id.setValue(
      this.references().products.find(item => item.id === line.controls.product_id.value)?.storage_unit_id ?? '',
    );
    this.retainProducts();
    this.form.markAsDirty();
  }

  save(): void {
    if (!this.canSave() || this.loading() || this.saving() || !this.referencesReady() || this.loadError()) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();

      return;
    }

    const values = this.form.getRawValue();
    const error = documentDraftError(values, this.references(), this.writeOff);
    if (error) {
      this.store.rejectSave(error);

      return;
    }

    const payload = documentPayload(values, this.writeOff, this.editing ? undefined : this.createId);
    if (!this.store.setDraft(payload)) {
      return;
    }

    this.form.disable({ emitEvent: false });
    this.store
      .saveDraft({ kind: this.kind, id: this.editing ? (this.id ?? undefined) : undefined })
      .pipe(finalize(() => this.applyFormLocks()))
      .subscribe(record => {
        this.fill(record);
        this.snackBar.open('Document saved.', 'Close', { duration: 4000 });
        if (!this.editing) {
          void this.router.navigate(['..', record.header.id], { relativeTo: this.route, replaceUrl: true });
        }
      });
  }

  back(): void {
    if (!this.saving()) {
      void this.router.navigate(['..'], { relativeTo: this.route });
    }
  }

  canLeave(): boolean {
    return confirmUnsavedChanges(this.form.dirty, this.saving());
  }

  private retainProducts(): void {
    this.products.retainProducts(this.form.controls.lines.controls.map(line => line.controls.product_id.value ?? ''));
  }

  private fill(record: StockDocument): void {
    this.form.reset(
      {
        document_date: localDateTime(record.header.document_date),
        warehouse_id: record.header.warehouse_id,
        comment: record.header.comment ?? '',
        reason_id: record.header.reason_id ?? '',
      },
      { emitEvent: false },
    );
    this.form.controls.lines.clear({ emitEvent: false });
    this.form.controls.lines.push(
      record.lines.map(line => createDocumentLine(line)),
      { emitEvent: false },
    );
    this.retainProducts();
    this.form.updateValueAndValidity();
    this.form.markAsPristine();
    this.applyFormLocks();
  }

  private applyFormLocks(): void {
    if (this.canSave() && !this.saving()) {
      this.form.enable({ emitEvent: false });
    } else {
      this.form.disable({ emitEvent: false });
    }
  }
}
