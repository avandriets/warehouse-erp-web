import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ProductsStore, WarehousesStore } from '@warehouse/master-data';

import { DOCUMENTS_CONFIG } from './config';
import { DocumentEditor, DocumentList } from './containers';
import { DocumentEditorStore } from './data-access/stores';
import { DOCUMENT_ROUTES } from './documents.routes';
import type { StockDocument, WarehouseReference } from './types';
import { decimalAmount } from './util';

const warehouse: WarehouseReference = {
  id: 'warehouse',
  name: 'Main',
  active: true,
  address_storage_enabled: false,
  tracking_mode: 'NONE',
};
const product = {
  id: 'product',
  code: 'P1',
  name: 'Product',
  active: true,
  storage_unit_id: 'unit',
  policy: { batch_expiry_required: false },
};
const unit = { id: 'unit', name: 'Piece', symbol: 'pc', active: true };
const reason = { id: 'reason', name: 'Inventory loss', active: true };
const saved: StockDocument = {
  header: {
    id: 'document',
    document_date: '2026-10-24T10:30:00Z',
    auto_number: 1,
    number: 'OP-000001',
    author_id: 'author',
    warehouse_id: 'warehouse',
    comment: 'Opening stock',
    status: 'DRAFT',
    created_at: '2026-10-24T10:30:00Z',
    updated_at: '2026-10-24T10:30:00Z',
  },
  lines: [
    {
      id: 'line',
      document_id: 'document',
      product_id: 'product',
      quantity: '0.1',
      unit_id: 'unit',
      line_number: 1,
      price: '0.2',
      amount: '0.02',
      created_at: '2026-10-24T10:30:00Z',
      updated_at: '2026-10-24T10:30:00Z',
    },
  ],
};

describe('stock document workflows', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  const can = vi.fn((permission: string) => !!permission);
  const snackBar = { open: vi.fn() };

  beforeEach(async () => {
    can.mockReset().mockReturnValue(true);
    snackBar.open.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'receipts', data: { kind: 'stock-receipts' }, children: DOCUMENT_ROUTES },
          { path: 'write-offs', data: { kind: 'stock-write-offs' }, children: DOCUMENT_ROUTES },
        ]),
        { provide: DOCUMENTS_CONFIG, useValue: { apiUrl: '/api', hasPermission: can } },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  function references(writeOff = false): void {
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    http.expectOne(req => req.url === '/api/catalog/products').flush({ items: [product], total: 1 });
    http.expectOne(req => req.url === '/api/catalog/units').flush({ items: [unit], total: 1 });
    if (writeOff) {
      http.expectOne(req => req.url === '/api/reference-data/adjustment-reasons').flush({ items: [reason], total: 1 });
    }
  }

  it('loads only headers, applies server filters, paginates and recovers from a failed list request', async () => {
    const page = await harness.navigateByUrl('/receipts?q=OP&status=DRAFT&limit=10&offset=10', DocumentList);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    const request = http.expectOne(req => req.url === '/api/documents/stock-receipts');
    expect(request.request.params.get('q')).toBe('OP');
    expect(request.request.params.get('offset')).toBe('10');
    request.flush({ items: [saved.header], total: 21 });
    await harness.fixture.whenStable();
    expect(page.total()).toBe(21);
    expect(harness.routeNativeElement?.textContent).toContain('OP-000001');
    expect(harness.routeNativeElement?.textContent).toContain('Main');
    page.page({ pageIndex: 2, pageSize: 10, length: 21 });
    await harness.fixture.whenStable();
    const next = http.expectOne(req => req.url === '/api/documents/stock-receipts');
    expect(next.request.params.get('offset')).toBe('20');
    next.flush({ detail: 'Unavailable' }, { status: 503, statusText: 'Unavailable' });
    await harness.fixture.whenStable();
    expect(page.rows()).toEqual([]);
    expect(page.error()).toBe('Unavailable');
    page.retry();
    await harness.fixture.whenStable();
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [], total: 0 });
    await harness.fixture.whenStable();
    expect(page.error()).toBeNull();
  });

  it('clears invalid date-range validation when returning to the current URL filters', async () => {
    const page = await harness.navigateByUrl('/receipts?limit=50&offset=0', DocumentList);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [saved.header], total: 1 });
    page.filters.patchValue({ date_from: '2026-10-25', date_to: '2026-10-01' });
    page.apply();
    expect(page.filters.hasError('dateRange')).toBe(true);
    expect(page.error()).toBeNull();
    expect(page.rows()).toHaveLength(1);
    page.filters.patchValue({ date_from: '', date_to: '' });
    page.apply();
    await harness.fixture.whenStable();
    expect(page.filters.valid).toBe(true);
    expect(page.error()).toBeNull();
    expect(page.rows()).toHaveLength(1);
    http.expectNone(req => req.url === '/api/documents/stock-receipts');
  });

  it('fills rows with one completed-form emission and stages one aggregate only when saving', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    const store = harness.routeDebugElement!.injector.get(DocumentEditorStore);
    const stage = vi.spyOn(store, 'setDraft');
    const changes = vi.fn();
    editor.form.valueChanges.subscribe(changes);
    references();
    http.expectOne('/api/documents/stock-receipts/document').flush({
      ...saved,
      lines: Array.from({ length: 20 }, (_, index) => ({
        ...saved.lines[0],
        id: `line-${index}`,
        line_number: index + 1,
      })),
    });
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0].lines).toHaveLength(20);
    expect(stage).not.toHaveBeenCalled();
    expect(editor.form.controls.lines.length).toBe(20);
    editor.form.controls.lines.at(0).controls.quantity.setValue('2.75');
    for (let index = 19; index > 0; index--) {
      editor.removeLine(index);
    }
    editor.addLine();
    editor.removeLine(1);
    expect(stage).not.toHaveBeenCalled();
    editor.save();
    expect(stage).toHaveBeenCalledTimes(1);
    const write = http.expectOne('/api/documents/stock-receipts/document');
    expect(write.request.body.lines).toEqual([
      { id: 'line-0', line_number: 1, product_id: 'product', unit_id: 'unit', quantity: '2.75', price: '0.2' },
    ]);
    write.flush(saved);
    expect(editor.form.pristine).toBe(true);
  });

  it('refreshes an already rendered OnPush line table after a batched reload', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    references();
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelectorAll('input[formControlName="quantity"]')).toHaveLength(1);
    editor.load();
    http.expectOne('/api/documents/stock-receipts/document').flush({
      ...saved,
      lines: [saved.lines[0], { ...saved.lines[0], id: 'second', line_number: 2, quantity: '3.75' }],
    });
    harness.detectChanges();
    await harness.fixture.whenStable();
    const quantities = harness.routeNativeElement?.querySelectorAll<HTMLInputElement>(
      'input[formControlName="quantity"]',
    );
    expect(quantities).toHaveLength(2);
    expect(quantities?.[1].value).toBe('3.75');
  });

  it('keeps UUIDs and values on failed creates and sends exact decimals without server-owned fields', async () => {
    const editor = await harness.navigateByUrl('/receipts/new', DocumentEditor);
    references();
    editor.form.patchValue({ warehouse_id: 'warehouse', comment: 'Opening stock' });
    editor.addLine();
    editor.form.controls.lines.at(0).patchValue({ product_id: 'product', quantity: '0.1', price: '0.2' });
    editor.selectProduct(0);
    expect(
      decimalAmount(
        editor.form.controls.lines.at(0).controls.quantity.value,
        editor.form.controls.lines.at(0).controls.price.value,
      ),
    ).toBe('0.02');
    editor.save();
    const first = http.expectOne('/api/documents/stock-receipts');
    const payload = first.request.body;
    expect(first.request.method).toBe('POST');
    expect(payload.header.id).toBeTruthy();
    expect(payload.lines[0]).toEqual({
      id: expect.any(String),
      product_id: 'product',
      quantity: '0.1',
      unit_id: 'unit',
      price: '0.2',
      line_number: 1,
    });
    expect(Object.keys(payload.header).sort()).toEqual(['comment', 'document_date', 'id', 'warehouse_id']);
    first.flush({ detail: 'Retry save' }, { status: 409, statusText: 'Conflict' });
    expect(editor.error()).toBe('Retry save');
    expect(editor.form.controls.lines.at(0).controls.quantity.value).toBe('0.1');
    expect(editor.form.enabled).toBe(true);
    editor.save();
    const retry = http.expectOne('/api/documents/stock-receipts');
    expect(retry.request.body).toEqual(payload);
    retry.flush(saved);
    await harness.fixture.whenStable();
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    references();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/receipts/document');
    expect(snackBar.open).toHaveBeenCalled();
  });

  it('saves write-offs without prices and replaces all lines with PUT, including removing the last line', async () => {
    const record = {
      header: { ...saved.header, reason_id: 'reason' },
      lines: saved.lines.map(line => ({
        id: line.id,
        document_id: line.document_id,
        product_id: line.product_id,
        quantity: line.quantity,
        unit_id: line.unit_id,
        line_number: line.line_number,
        created_at: line.created_at,
        updated_at: line.updated_at,
      })),
    };
    const editor = await harness.navigateByUrl('/write-offs/document', DocumentEditor);
    http.expectOne('/api/documents/stock-write-offs/document').flush(record);
    references(true);
    await harness.fixture.whenStable();
    expect(editor.form.enabled).toBe(true);
    editor.form.controls.lines.at(0).controls.quantity.setValue('3.250');
    editor.save();
    const update = http.expectOne('/api/documents/stock-write-offs/document');
    expect(update.request.method).toBe('PUT');
    expect(update.request.body.header.reason_id).toBe('reason');
    expect(update.request.body.header.id).toBeUndefined();
    expect(update.request.body.lines[0].id).toBe('line');
    expect(update.request.body.lines[0].price).toBeUndefined();
    expect(update.request.body.lines[0].amount).toBeUndefined();
    update.flush(record);
    editor.removeLine(0);
    editor.save();
    const clear = http.expectOne('/api/documents/stock-write-offs/document');
    expect(clear.request.body.lines).toEqual([]);
    clear.flush({ ...record, lines: [] });
  });

  it('rejects duplicate products, precision overflow, inactive references and addressed warehouses before HTTP', async () => {
    const editor = await harness.navigateByUrl('/receipts/new', DocumentEditor);
    references();
    editor.form.patchValue({ warehouse_id: 'warehouse' });
    editor.addLine();
    editor.addLine();
    for (const line of editor.form.controls.lines.controls) {
      line.patchValue({ product_id: 'product', unit_id: 'unit' });
    }
    editor.save();
    expect(editor.error()).toContain('only once');
    editor.removeLine(1);
    const quantity = editor.form.controls.lines.at(0).controls.quantity;
    quantity.setValue('0.0000000001');
    editor.save();
    expect(quantity.invalid).toBe(true);
    quantity.setValue('1');
    const warehousesStore = harness.routeDebugElement!.injector.get(WarehousesStore);
    const productsStore = harness.routeDebugElement!.injector.get(ProductsStore);
    warehousesStore.upsert({ ...warehousesStore.entities()[0], address_storage_enabled: true });
    editor.save();
    expect(editor.error()).toContain('without address-based storage');
    warehousesStore.upsert({ ...warehousesStore.entities()[0], address_storage_enabled: false });
    productsStore.upsert({ ...productsStore.entities()[0], active: false });
    editor.save();
    expect(editor.error()).toContain('product activity');
    http.expectNone(req => req.method !== 'GET');
  });

  it.each(['posted', 'permission'])('locks editing for %s documents', async mode => {
    if (mode === 'permission') {
      can.mockImplementation(permission => permission !== 'inventory.document.edit');
    }
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    http
      .expectOne('/api/documents/stock-receipts/document')
      .flush({ ...saved, header: { ...saved.header, status: mode === 'posted' ? 'POSTED' : 'DRAFT' } });
    references();
    await harness.fixture.whenStable();
    expect(editor.canSave()).toBe(false);
    expect(editor.form.disabled).toBe(true);
    editor.save();
    http.expectNone(req => req.method !== 'GET');
    expect(harness.routeNativeElement?.textContent).toContain('viewing only');
    expect(harness.routeNativeElement?.querySelector('button[aria-label^="Clear"]')).toBeNull();
  });

  it('renders an existing document when reference access fails and retries references without losing edits', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    const requests = http.match(req => req.url !== '/api/documents/stock-receipts/document');
    for (const req of requests) {
      if (!req.cancelled) {
        req.flush({ detail: 'No catalog access' }, { status: 403, statusText: 'Forbidden' });
      }
    }
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('OP-000001');
    expect(editor.referencesReady()).toBe(false);
    editor.form.controls.comment.setValue('Preserve this');
    editor.loadReferences();
    references();
    expect(editor.form.controls.comment.value).toBe('Preserve this');
    expect(editor.referencesReady()).toBe(true);
  });

  it('retains successful reference stores and retries only the failed dependency', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    http.expectOne(req => req.url === '/api/catalog/units').flush({ items: [unit], total: 1 });
    http
      .expectOne(req => req.url === '/api/catalog/products')
      .flush({ detail: 'Catalog unavailable' }, { status: 503, statusText: 'Unavailable' });
    expect(editor.references().warehouses).toEqual([warehouse]);
    expect(editor.references().units).toEqual([unit]);
    expect(editor.referenceState().rejected).toBe(true);
    expect(editor.referencesReady()).toBe(false);
    editor.form.controls.comment.setValue('Unsaved comment');
    editor.loadReferences();
    editor.loadReferences();
    http.expectNone(req => req.url === '/api/warehouses' || req.url === '/api/catalog/units');
    http.expectOne(req => req.url === '/api/catalog/products').flush({ items: [product], total: 1 });
    expect(editor.referencesReady()).toBe(true);
    expect(editor.form.controls.comment.value).toBe('Unsaved comment');
    editor.loadReferences();
    http.expectNone(req => req.url.startsWith('/api/catalog/'));
  });

  it('loads one bounded product page for a large catalog and resolves saved selections by ID', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    const store = harness.routeDebugElement!.injector.get(ProductsStore);
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    http.expectOne(req => req.url === '/api/catalog/units').flush({ items: [unit], total: 1 });
    const search = http.expectOne(req => req.url === '/api/catalog/products');
    expect(search.request.params.get('limit')).toBe('25');
    search.flush({
      items: Array.from({ length: 25 }, (_, index) => ({ ...product, id: `p-${index}` })),
      total: 100000,
    });
    expect(editor.referencesReady()).toBe(false);
    http.expectOne('/api/catalog/products/product').flush(product);
    expect(store.searchResults()).toHaveLength(25);
    expect(store.entities()).toHaveLength(26);
    expect(editor.referencesReady()).toBe(true);
    http.expectNone(req => req.url === '/api/catalog/products');
    editor.productQuery.set('needle');
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 350));
    const next = http.expectOne(req => req.url === '/api/catalog/products');
    expect(next.request.params.get('q')).toBe('needle');
    next.flush({ items: [{ ...product, id: 'needle', name: 'Needle' }], total: 1 });
    expect(
      store
        .entities()
        .map(item => item.id)
        .sort(),
    ).toEqual(['needle', 'product']);
    expect(editor.form.controls.lines.at(0).controls.product_id.value).toBe('product');
    expect(editor.referencesReady()).toBe(true);
  });

  it('searches and selects a product through the shared autocomplete in a document row', async () => {
    const editor = await harness.navigateByUrl('/receipts/new', DocumentEditor);
    references();
    editor.addLine();
    harness.detectChanges();
    await harness.fixture.whenStable();
    const input = harness.routeNativeElement!.querySelector<HTMLInputElement>('input[aria-label="Product 1"]')!;
    input.focus();
    input.value = 'Needle';
    input.dispatchEvent(new Event('input'));
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 350));
    http
      .expectOne(req => req.url === '/api/catalog/products' && req.params.get('q') === 'Needle')
      .flush({ items: [{ ...product, id: 'needle', name: 'Needle' }], total: 1 });
    await harness.fixture.whenStable();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40 }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 }));
    harness.detectChanges();
    await harness.fixture.whenStable();
    const line = editor.form.controls.lines.at(0);
    expect(line.controls.product_id.value).toBe('needle');
    expect(line.controls.unit_id.value).toBe('unit');
  });

  it('cancels outdated product searches before applying the next result', async () => {
    const editor = await harness.navigateByUrl('/receipts/new', DocumentEditor);
    references();
    harness.detectChanges();
    await harness.fixture.whenStable();
    editor.productQuery.set('old');
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 350));
    const old = http.expectOne(req => req.url === '/api/catalog/products' && req.params.get('q') === 'old');
    editor.productQuery.set('new');
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 350));
    const current = http.expectOne(req => req.url === '/api/catalog/products' && req.params.get('q') === 'new');
    expect(old.cancelled).toBe(true);
    current.flush({ items: [{ ...product, id: 'new' }], total: 1 });
    expect(editor.productOptions().map(item => item.id)).toEqual(['new']);
  });

  it('cancels reference requests owned by the editor when leaving the screen', async () => {
    await harness.navigateByUrl('/receipts/new', DocumentEditor);
    const pending = http.match(req => !req.url.startsWith('/api/documents/'));
    await harness.navigateByUrl('/receipts', DocumentList);
    expect(pending).toHaveLength(3);
    expect(pending.every(request => request.cancelled)).toBe(true);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [], total: 0 });
  });

  it('loads another document when the route UUID changes without reusing stale form data', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    references();
    const nextEditor = await harness.navigateByUrl('/receipts/second', DocumentEditor);
    expect(nextEditor).toBe(editor);
    http
      .expectOne('/api/documents/stock-receipts/second')
      .flush({ ...saved, header: { ...saved.header, id: 'second', comment: 'Second document' }, lines: [] });
    expect(editor.id).toBe('second');
    expect(editor.form.controls.comment.value).toBe('Second document');
    expect(editor.form.controls.lines.length).toBe(0);
    await harness.navigateByUrl('/receipts/slow', DocumentEditor);
    const slow = http.expectOne('/api/documents/stock-receipts/slow');
    await harness.navigateByUrl('/receipts/latest', DocumentEditor);
    expect(slow.cancelled).toBe(true);
    http
      .expectOne('/api/documents/stock-receipts/latest')
      .flush({ ...saved, header: { ...saved.header, id: 'latest' } });
    expect(editor.record()?.header.id).toBe('latest');
  });

  it('allows saving persisted exponent-form decimals as exact plain decimal strings', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    const document = { ...saved, lines: [{ ...saved.lines[0], quantity: '1E-9', price: '0E-9' }] };
    http.expectOne('/api/documents/stock-receipts/document').flush(document);
    references();
    expect(editor.form.valid).toBe(true);
    editor.save();
    const update = http.expectOne('/api/documents/stock-receipts/document');
    expect(update.request.body.lines[0].quantity).toBe('0.000000001');
    expect(update.request.body.lines[0].price).toBe('0.000000000');
    update.flush(document);
  });

  it('edits quantity through the actual input, accepts decimal commas and saves exact normalized values', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    references();
    await harness.fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const quantity = await loader.getHarness(MatInputHarness.with({ selector: '[formControlName="quantity"]' }));
    const price = await loader.getHarness(MatInputHarness.with({ selector: '[formControlName="price"]' }));
    expect(await quantity.isDisabled()).toBe(false);
    await quantity.setValue('2,5');
    await price.setValue('10,20');
    await harness.fixture.whenStable();
    expect(await quantity.getValue()).toBe('2,5');
    expect(editor.form.controls.lines.at(0).controls.quantity.value).toBe('2,5');
    expect(editor.form.valid).toBe(true);
    expect(
      decimalAmount(
        editor.form.controls.lines.at(0).controls.quantity.value,
        editor.form.controls.lines.at(0).controls.price.value,
      ),
    ).toBe('25.5');
    const root = harness.routeNativeElement as HTMLElement;
    expect(root.querySelector('button[aria-label="Save draft"] mat-icon')?.textContent).toBe('save');
    expect(root.querySelector('[data-document-total]')?.textContent).toBe('25.5');
    expect(root.querySelector('tbody mat-label')).toBeNull();
    editor.save();
    const request = http.expectOne('/api/documents/stock-receipts/document');
    expect(request.request.body.lines[0].quantity).toBe('2.5');
    expect(request.request.body.lines[0].price).toBe('10.20');
    request.flush(saved);
  });

  it('uses working breadcrumb links to the document section and the current list', async () => {
    await harness.navigateByUrl('/write-offs/document', DocumentEditor);
    http
      .expectOne('/api/documents/stock-write-offs/document')
      .flush({ ...saved, header: { ...saved.header, reason_id: 'reason' } });
    references(true);
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement as HTMLElement;
    const crumbs = root.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Breadcrumb"] a');
    expect(crumbs[0].getAttribute('href')).toBe('/documents');
    expect(crumbs[1].getAttribute('href')).toBe('/write-offs');
    crumbs[1].click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/write-offs');
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    http.expectOne(req => req.url === '/api/documents/stock-write-offs').flush({ items: [], total: 0 });
  });

  it('clears filled editor fields without changing line identity and leaves required fields invalid', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    references();
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('button[aria-label="Clear quantity 1"]')!.click();
    await harness.fixture.whenStable();
    const line = editor.form.controls.lines.at(0);
    expect(line.controls.quantity.value).toBe('');
    expect(line.controls.quantity.invalid).toBe(true);
    expect(line.controls.id.value).toBe('line');
    expect(editor.form.dirty).toBe(true);
    expect(root.querySelector('button[aria-label="Clear quantity 1"]')).toBeNull();
    root.querySelector<HTMLButtonElement>('button[aria-label="Clear product 1"]')!.click();
    await harness.fixture.whenStable();
    expect(line.controls.product_id.value).toBeNull();
    expect(line.controls.unit_id.value).toBe('');
    root.querySelector<HTMLButtonElement>('button[aria-label="Clear comment"]')!.click();
    await harness.fixture.whenStable();
    expect(editor.form.controls.comment.value).toBe('');
    expect(root.querySelector('button[aria-label="Clear comment"]')).toBeNull();
    http.expectNone(req => req.method !== 'GET');
  });

  it('clears list filters and applies the resulting query with pagination reset', async () => {
    const list = await harness.navigateByUrl('/receipts?q=OP&status=DRAFT&offset=50', DocumentList);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [], total: 0 });
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [], total: 0 });
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('button[aria-label="Clear document number"]')!.click();
    await harness.fixture.whenStable();
    const clearedSearch = http.expectOne(req => req.url === '/api/documents/stock-receipts');
    expect(clearedSearch.request.params.get('q')).toBeNull();
    expect(clearedSearch.request.params.get('status')).toBe('DRAFT');
    clearedSearch.flush({ items: [], total: 0 });
    await harness.fixture.whenStable();
    root.querySelector<HTMLButtonElement>('button[aria-label="Clear status filter"]')!.click();
    await harness.fixture.whenStable();
    expect(list.filters.controls.q.value).toBe('');
    expect(list.filters.controls.status.value).toBe('');
    expect(root.querySelector('button[aria-label="Clear document number"]')).toBeNull();
    const request = http.expectOne(req => req.url === '/api/documents/stock-receipts');
    expect(request.request.params.get('q')).toBeNull();
    expect(request.request.params.get('status')).toBeNull();
    expect(request.request.params.get('offset')).toBe('0');
    request.flush({ items: [], total: 0 });
  });

  it('uses the standard state container to load, retry failed reads and preserve the form on save errors', async () => {
    const editor = await harness.navigateByUrl('/receipts/document', DocumentEditor);
    const root = harness.routeNativeElement as HTMLElement;
    expect(root.querySelector('ui-state-container mat-spinner')).not.toBeNull();
    http
      .expectOne('/api/documents/stock-receipts/document')
      .flush({ detail: 'Read failed' }, { status: 503, statusText: 'Unavailable' });
    references();
    await harness.fixture.whenStable();
    expect(root.querySelector('ui-state-container [role="alert"]')?.textContent).toContain('Read failed');
    const retry = Array.from(root.querySelectorAll<HTMLButtonElement>('ui-state-container button')).find(
      button => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeTruthy();
    retry!.click();
    http.expectOne('/api/documents/stock-receipts/document').flush(saved);
    await harness.fixture.whenStable();
    editor.form.controls.comment.setValue('Keep my edits');
    editor.save();
    await harness.fixture.whenStable();
    expect(root.querySelector('ui-state-container mat-progress-bar')).not.toBeNull();
    expect(root.querySelector('form#document-form')).not.toBeNull();
    http
      .expectOne('/api/documents/stock-receipts/document')
      .flush({ detail: 'Save failed' }, { status: 409, statusText: 'Conflict' });
    await harness.fixture.whenStable();
    expect(root.querySelector('ui-state-container [role="alert"]')?.textContent).toContain('Save failed');
    expect(editor.form.controls.comment.value).toBe('Keep my edits');
    expect(editor.form.enabled).toBe(true);
  });

  it('keeps a new comment collapsed, retains its value when collapsed and updates the exact total after row changes', async () => {
    const editor = await harness.navigateByUrl('/receipts/new', DocumentEditor);
    references();
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement as HTMLElement;
    const comment = root.querySelector<HTMLDetailsElement>('details')!;
    expect(comment.open).toBe(false);
    expect(root.querySelector('button[aria-label="About document number"]')).not.toBeNull();
    comment.open = true;
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const input = await loader.getHarness(MatInputHarness.with({ selector: '[formControlName="comment"]' }));
    await input.setValue('Opening balances');
    comment.open = false;
    await harness.fixture.whenStable();
    expect(editor.form.controls.comment.value).toBe('Opening balances');
    expect(comment.open).toBe(false);
    root.querySelector<HTMLButtonElement>('button[aria-label="Add line"]')!.click();
    await harness.fixture.whenStable();
    root.querySelector<HTMLButtonElement>('button[aria-label="Add line"]')!.click();
    await harness.fixture.whenStable();
    const quantities = await loader.getAllHarnesses(MatInputHarness.with({ selector: '[formControlName="quantity"]' }));
    const prices = await loader.getAllHarnesses(MatInputHarness.with({ selector: '[formControlName="price"]' }));
    await quantities[0].setValue('0.1');
    await prices[0].setValue('0.2');
    await quantities[1].setValue('0.2');
    await prices[1].setValue('0.2');
    await harness.fixture.whenStable();
    expect(root.querySelector('[data-document-total]')?.textContent).toBe('0.06');
    root.querySelector<HTMLButtonElement>('button[aria-label="Remove line 2"]')!.click();
    await harness.fixture.whenStable();
    expect(root.querySelector('[data-document-total]')?.textContent).toBe('0.02');
    root.querySelector<HTMLButtonElement>('button[aria-label="Clear quantity 1"]')!.click();
    await harness.fixture.whenStable();
    expect(root.querySelector('[data-document-total]')?.textContent).toBe('—');
    root.querySelector<HTMLButtonElement>('button[aria-label="Remove line 1"]')!.click();
    await harness.fixture.whenStable();
    expect(root.querySelector('[data-document-total]')?.textContent).toBe('0');
  });

  it('keeps table headers for empty lists, hides pagination, and expands advanced filters on demand', async () => {
    await harness.navigateByUrl('/receipts', DocumentList);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [], total: 0 });
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement as HTMLElement;
    expect(root.querySelector('ui-state-container table thead')?.textContent).toContain('Number');
    expect(root.textContent).toContain('No capitalization documents yet');
    expect(root.querySelector('mat-paginator')).toBeNull();
    const panel = root.querySelector<HTMLElement>('#document-advanced-filters')!;
    expect(panel.hidden).toBe(true);
    const toggle = root.querySelector<HTMLButtonElement>('button[aria-label="Additional filters"]')!;
    toggle.click();
    await harness.fixture.whenStable();
    expect(panel.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    await harness.fixture.whenStable();
    expect(panel.hidden).toBe(true);
    http.expectNone(req => req.url.startsWith('/api/documents/'));
  });

  it('restores advanced filters from the URL and resets them together with the page', async () => {
    const list = await harness.navigateByUrl(
      '/write-offs?warehouse_id=warehouse&date_from=2026-10-01&status=DRAFT&offset=50',
      DocumentList,
    );
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    const initial = http.expectOne(req => req.url === '/api/documents/stock-write-offs');
    expect(initial.request.params.get('warehouse_id')).toBe('warehouse');
    expect(initial.request.params.get('date_from')).toBe(new Date('2026-10-01T00:00:00').toISOString());
    initial.flush({ items: [], total: 0 });
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement as HTMLElement;
    expect(list.filtersExpanded()).toBe(true);
    expect(root.textContent).toContain('No matching documents');
    root.querySelector<HTMLButtonElement>('button[aria-label="Reset filters"]')!.click();
    await harness.fixture.whenStable();
    const reset = http.expectOne(req => req.url === '/api/documents/stock-write-offs');
    for (const key of ['warehouse_id', 'date_from', 'date_to', 'status', 'q']) {
      expect(reset.request.params.get(key)).toBeNull();
    }
    expect(reset.request.params.get('offset')).toBe('0');
    reset.flush({ items: [], total: 0 });
    await harness.fixture.whenStable();
    expect(root.textContent).toContain('No write-off documents yet');
    expect(root.querySelector('button[aria-label="Reset filters"]')).toBeNull();
  });

  it('does not restore a pending search after clearing it before the debounce', async () => {
    await harness.navigateByUrl('/receipts?limit=50&offset=0', DocumentList);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [warehouse], total: 1 });
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [], total: 0 });
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const search = await loader.getHarness(MatInputHarness.with({ selector: '[aria-label="Search document number"]' }));
    await search.setValue('pending');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('button[aria-label="Clear document number"]')!.click();
    await new Promise(resolve => setTimeout(resolve, 350));
    expect(await search.getValue()).toBe('');
    http.expectNone(req => req.url === '/api/documents/stock-receipts');
  });

  it('debounces number searches, resets pagination and cancels superseded requests', async () => {
    await harness.navigateByUrl('/receipts?offset=50', DocumentList);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [], total: 0 });
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [], total: 0 });
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const search = await loader.getHarness(MatInputHarness.with({ selector: '[aria-label="Search document number"]' }));
    await search.setValue('OP');
    http.expectNone(req => req.url === '/api/documents/stock-receipts');
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toContain('q=OP'));
    const first = http.expectOne(req => req.url === '/api/documents/stock-receipts');
    expect(first.request.params.get('offset')).toBe('0');
    await search.setValue('OP-2');
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toContain('q=OP-2'));
    expect(first.cancelled).toBe(true);
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [saved.header], total: 1 });
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('mat-paginator')).not.toBeNull();
  });

  it('keeps pagination available when an old page is empty but earlier documents still exist', async () => {
    await harness.navigateByUrl('/receipts?offset=50', DocumentList);
    http.expectOne(req => req.url === '/api/warehouses').flush({ items: [], total: 0 });
    http.expectOne(req => req.url === '/api/documents/stock-receipts').flush({ items: [], total: 3 });
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('No documents on this page');
    expect(harness.routeNativeElement?.querySelector('mat-paginator')).not.toBeNull();
  });

  it('asks before leaving a changed draft and blocks navigation during save', async () => {
    const editor = await harness.navigateByUrl('/receipts/new', DocumentEditor);
    references();
    editor.addLine();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(editor.canLeave()).toBe(false);
    expect(confirm).toHaveBeenCalled();
    confirm.mockReturnValue(true);
    expect(editor.canLeave()).toBe(true);
    editor.form.patchValue({ warehouse_id: 'warehouse' });
    editor.form.controls.lines.clear();
    editor.save();
    expect(editor.canLeave()).toBe(false);
    http
      .expectOne('/api/documents/stock-receipts')
      .flush({ detail: 'Save rejected' }, { status: 409, statusText: 'Conflict' });
  });
});
