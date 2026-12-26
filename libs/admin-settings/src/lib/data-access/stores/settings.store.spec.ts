import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AUTH_CONFIG } from '@warehouse/auth';

import type { AccountingSettings, DocumentNumbering, EnterpriseSettings, NegativeStockValue } from '../../types';
import { SettingsStore } from './settings.store';

const snapshot: {
  enterprise: EnterpriseSettings;
  accounting: AccountingSettings;
  numbering: DocumentNumbering[];
  negative: NegativeStockValue[];
  currencies: never[];
} = {
  currencies: [],
  enterprise: {
    id: 'enterprise',
    version: 1,
    legal_name: 'Company',
    display_name: 'Company',
    tax_identifier: null,
    tax_identifier_label: 'Tax identifier',
    registration_identifier: null,
    registration_identifier_label: 'Registration identifier',
    legal_address: null,
    postal_address: null,
    contact_details: null,
    payment_details: null,
    logo_url: null,
  },
  accounting: {
    id: 'accounting',
    version: 1,
    currency_id: null,
    default_vat_rate_id: null,
    cost_accounting_enabled: false,
    cost_valuation_method: 'FIFO',
    changes_locked_through: null,
    accounting_timezone: 'UTC',
    vat_enabled: false,
    price_entry_mode: 'TAX_EXCLUSIVE',
  },
  numbering: [{ id: 'rule', version: 1, document_type: 'GOODS_ISSUE', prefix: '', numeric_width: 6 }],
  negative: [],
};

const negativePath = '/api/settings/definitions/inventory.negative_stock_allowed/values';

describe('independent settings resources', () => {
  let http: HttpTestingController;
  let store: InstanceType<typeof SettingsStore>;
  const snackBar = { open: vi.fn() };
  beforeEach(() => {
    snackBar.open.mockClear();
    TestBed.configureTestingModule({
      providers: [
        SettingsStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AUTH_CONFIG, useValue: { apiUrl: '/api' } },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(SettingsStore);
  });
  afterEach(() => http.verify());

  function seed(): void {
    store.enterprise.setData(snapshot.enterprise);
    store.accounting.setData(snapshot.accounting);
    store.negative.replaceAll(snapshot.negative);
    store.numbering.replaceAll(snapshot.numbering);
  }

  it('loads resources independently and starts requests only on subscription', () => {
    const load = store.enterprise.load();
    http.expectNone(() => true);
    load.subscribe();
    store.accounting.load().subscribe();
    http.expectOne('/api/settings/enterprise').flush({}, { status: 503, statusText: 'Offline' });
    http.expectOne('/api/settings/accounting').flush(snapshot.accounting);
    expect(store.enterpriseState().rejected).toBe(true);
    expect(store.accountingState().resolved).toBe(true);
    store.enterprise.load().subscribe();
    http.expectOne('/api/settings/enterprise').flush(snapshot.enterprise);
    http.expectNone('/api/settings/accounting');
    expect(store.enterprise.data()).toEqual(snapshot.enterprise);
  });

  it('saves only changed fields and allows unrelated sections to save independently', () => {
    seed();
    store.saveEnterprise({ ...snapshot.enterprise, display_name: 'Updated' }).subscribe();
    store.saveAccounting({ ...snapshot.accounting, vat_enabled: true }).subscribe();
    const enterprise = http.expectOne('/api/settings/enterprise');
    const accounting = http.expectOne('/api/settings/accounting');
    expect(enterprise.request.body).toEqual({ display_name: 'Updated' });
    expect(accounting.request.body).toEqual({ vat_enabled: true });
    store.saveEnterprise({ ...snapshot.enterprise, display_name: 'Duplicate' }).subscribe();
    http.expectNone('/api/settings/enterprise');
    accounting.flush({ ...snapshot.accounting, vat_enabled: true });
    expect(store.enterprise.saving()).toBe(true);
    expect(store.accounting.saving()).toBe(false);
    enterprise.flush({ ...snapshot.enterprise, display_name: 'Updated' });
    expect(store.numbering.entities()).toEqual(snapshot.numbering);
    expect(snackBar.open).toHaveBeenCalledTimes(2);
  });

  it('preserves saved data after a failed write and retries without a version precondition', () => {
    seed();
    store.saveEnterprise({ ...snapshot.enterprise, display_name: 'Updated' }).subscribe();
    http.expectOne('/api/settings/enterprise').flush({ detail: 'Locked' }, { status: 409, statusText: 'Conflict' });
    expect(store.enterprise.data()).toEqual(snapshot.enterprise);
    expect(store.enterprise.actionError()).toBe('Locked');
    expect(store.enterpriseState().resolved).toBe(true);
    expect(snackBar.open).not.toHaveBeenCalled();
    store.saveEnterprise({ ...snapshot.enterprise, display_name: 'Updated' }).subscribe();
    const retry = http.expectOne('/api/settings/enterprise');
    expect(retry.request.body).toEqual({ display_name: 'Updated' });
    retry.flush({ ...snapshot.enterprise, display_name: 'Updated' });
  });

  it('notifies only the requesting instance and cancels on unsubscribe', () => {
    seed();
    const scope = Injector.create({ parent: TestBed.inject(Injector), providers: [SettingsStore] });
    try {
      const other = scope.get(SettingsStore);
      other.enterprise.setData(snapshot.enterprise);
      store.saveEnterprise({ ...snapshot.enterprise, display_name: 'Updated' }).subscribe();
      http.expectOne('/api/settings/enterprise').flush({ ...snapshot.enterprise, display_name: 'Updated' });
      expect(snackBar.open).toHaveBeenCalledTimes(1);
      const cancelled = other.saveEnterprise({ ...snapshot.enterprise, display_name: 'Other' }).subscribe();
      const request = http.expectOne('/api/settings/enterprise');
      cancelled.unsubscribe();
      expect(request.cancelled).toBe(true);
      expect(snackBar.open).toHaveBeenCalledTimes(1);
    } finally {
      scope.destroy();
    }
  });

  it('skips unchanged saves without reporting success', () => {
    seed();
    store.saveEnterprise(snapshot.enterprise).subscribe();
    store.saveAccounting(snapshot.accounting).subscribe();
    store.saveNumbering(snapshot.numbering[0], snapshot.numbering[0]).subscribe();
    store.saveNegative(false).subscribe();
    http.expectNone(() => true);
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('checks accounting dependencies without treating failed or pending settings as defaults', () => {
    seed();
    store.negative.reset();
    store.saveAccounting({ ...snapshot.accounting, cost_accounting_enabled: true }).subscribe();
    expect(store.validationError()).toContain('load negative-stock settings');
    store.negative.replaceAll([
      { id: 'scoped', version: 1, scope_type: 'WAREHOUSE', scope_id: 'warehouse', value: true },
    ]);
    store.saveAccounting({ ...snapshot.accounting, cost_accounting_enabled: true }).subscribe();
    expect(store.validationError()).toContain('scoped overrides');
    store.accounting.setData({ ...snapshot.accounting, cost_accounting_enabled: true });
    store.saveNegative(true).subscribe();
    expect(store.validationError()).toContain('unavailable');
    http.expectNone(() => true);
  });

  it('retains scoped overrides when adding and updating the global negative-stock value', () => {
    seed();
    const scoped = { id: 'scoped', version: 1, scope_type: 'WAREHOUSE' as const, scope_id: 'warehouse', value: false };
    store.negative.replaceAll([scoped]);
    store.saveNegative(true).subscribe();
    http.expectOne(negativePath).flush({ id: 'global', version: 1, scope_type: 'GLOBAL', scope_id: null, value: true });
    expect(store.globalNegative()?.value).toBe(true);
    expect(store.negative.entityById('scoped')).toEqual(scoped);
    store.saveNegative(false).subscribe();
    http
      .expectOne(negativePath)
      .flush({ id: 'global', version: 2, scope_type: 'GLOBAL', scope_id: null, value: false });
    expect(store.globalNegative()?.value).toBe(false);
    expect(store.negative.entities()).toHaveLength(2);
  });
});
