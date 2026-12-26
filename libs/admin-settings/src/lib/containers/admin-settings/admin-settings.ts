import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { type AbstractControl } from '@angular/forms';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { AUTH_CONFIG } from '@warehouse/auth';
import { CurrenciesApiService, CurrenciesStore, MASTER_DATA_API_CONFIG } from '@warehouse/master-data';
import { confirmUnsavedChanges, PageLayout } from '@warehouse/shared';
import type { Observable } from 'rxjs';
import { finalize } from 'rxjs';

import {
  AccountingSettingsSection,
  EnterpriseSettingsSection,
  NegativeStockSettingsSection,
  NumberingSettingsSection,
} from '../../components';
import { SettingsStore } from '../../data-access/stores';
import type {
  AccountingFields,
  AccountingSettings,
  DocumentNumbering,
  EnterpriseEditableFields,
  EnterpriseSettings,
} from '../../types';
import type { NumberingEditor } from '../../types';
import {
  createAccountingForm,
  createEnterpriseForm,
  createNegativeStockForm,
  createNumberingEditors,
  ENTERPRISE_FIELDS,
} from '../../util';

@Component({
  selector: 'admin-settings',
  providers: [
    SettingsStore,
    CurrenciesApiService,
    CurrenciesStore,
    { provide: MASTER_DATA_API_CONFIG, useFactory: () => ({ apiUrl: inject(AUTH_CONFIG).apiUrl }) },
  ],
  imports: [
    PageLayout,
    MatTabsModule,
    RouterLink,
    EnterpriseSettingsSection,
    AccountingSettingsSection,
    NegativeStockSettingsSection,
    NumberingSettingsSection,
  ],
  templateUrl: './admin-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSettings {
  private readonly store = inject(SettingsStore);

  private readonly currencyStore = inject(CurrenciesStore);
  readonly enterpriseState = this.store.enterpriseState;
  readonly accountingState = this.store.accountingState;
  readonly negativeState = this.store.negativeState;
  readonly numberingState = this.store.numberingState;
  readonly currenciesState = computed(() => ({ ...this.currencyStore.entityState(), empty: false }));
  readonly currencies = this.currencyStore.entities;
  readonly enterpriseError = this.store.enterprise.actionError;
  readonly accountingError = computed(
    () =>
      this.store.accounting.actionError() ||
      (this.store.validationSection() === 'accounting' ? this.store.validationError() : null),
  );
  readonly negativeError = computed(
    () =>
      this.store.negative.actionError() ||
      (this.store.validationSection() === 'negative' ? this.store.validationError() : null),
  );
  readonly numberingError = this.store.numbering.actionError;
  readonly costEnabled = signal(false);
  readonly negativeUnavailable = computed(
    () =>
      this.store.negative.saving() ||
      this.costEnabled() ||
      !this.store.accounting.loaded() ||
      !!this.store.accounting.error() ||
      this.store.accounting.loading() ||
      this.store.accounting.saving() ||
      !!this.store.accounting.data()?.cost_accounting_enabled,
  );
  readonly scopedNegative = this.store.scopedNegative;
  readonly numbering = signal<NumberingEditor[]>([]);
  readonly enterpriseForm = createEnterpriseForm();
  readonly accountingForm = createAccountingForm();
  readonly negativeForm = createNegativeStockForm();

  constructor() {
    this.accountingForm.controls.cost_accounting_enabled.valueChanges.pipe(takeUntilDestroyed()).subscribe(enabled => {
      if (
        enabled &&
        (!this.store.negative.loaded() ||
          this.store.negative.error() ||
          this.store.negative.loading() ||
          this.store.negative.saving() ||
          this.negativeForm.getRawValue().allowed ||
          this.store.negativeStockEnabled())
      ) {
        this.accountingForm.controls.cost_accounting_enabled.setValue(false, { emitEvent: false });
        this.store.rejectAccounting(
          'Before enabling cost accounting, disable and save the global negative-stock allowance and clear any enabled scoped overrides.',
        );

        return;
      }

      this.costEnabled.set(enabled);
      this.syncNegativeControl();
    });
    this.load();
  }

  canLeave(): boolean {
    const dirty =
      this.enterpriseForm.dirty ||
      this.accountingForm.dirty ||
      this.negativeForm.dirty ||
      this.numbering().some(editor => editor.form.dirty);
    const saving =
      this.store.enterprise.saving() ||
      this.store.accounting.saving() ||
      this.store.negative.saving() ||
      this.store.numbering.saving();

    return confirmUnsavedChanges(dirty, saving);
  }

  load(): void {
    if (!this.store.enterprise.loaded() || this.store.enterprise.error()) {
      this.reloadEnterprise();
    }
    if (!this.store.accounting.loaded() || this.store.accounting.error()) {
      this.reloadAccounting();
    }
    if (!this.store.negative.loaded() || this.store.negative.error()) {
      this.reloadNegative();
    }
    if (!this.store.numbering.loaded() || this.store.numbering.error()) {
      this.reloadNumbering();
    }
    if (!this.currencyStore.loaded() || this.currencyStore.error()) {
      this.loadCurrencies();
    }
  }

  reloadEnterprise(): void {
    if (!this.enterpriseState().pending) {
      this.store.enterprise.load().subscribe(record => this.resetEnterprise(record));
    }
  }

  reloadAccounting(): void {
    if (!this.accountingState().pending) {
      this.store.accounting.load().subscribe(record => {
        this.resetAccounting(record);
        this.syncNegativeControl();
      });
    }
  }

  reloadNegative(): void {
    if (!this.negativeState().pending) {
      this.store.negative.load().subscribe(() => {
        this.negativeForm.reset({ allowed: this.store.globalNegative()?.value ?? false });
        this.syncNegativeControl();
      });
    }
  }

  reloadNumbering(): void {
    if (!this.numberingState().pending) {
      this.store.numbering.load().subscribe(page => this.resetNumbering(page.entities));
    }
  }

  loadCurrencies(): void {
    if (!this.currencyStore.loading()) {
      this.currencyStore.loadAll({ limit: 100, offset: 0 }).subscribe();
    }
  }

  dismissEnterpriseError(): void {
    this.store.enterprise.dismissActionError();
  }

  dismissAccountingError(): void {
    this.store.accounting.dismissActionError();
    this.store.dismissValidation();
  }

  dismissNegativeError(): void {
    this.store.negative.dismissActionError();
    this.store.dismissValidation();
  }

  dismissNumberingError(): void {
    this.store.numbering.dismissActionError();
  }

  saveEnterprise(): void {
    if (this.enterpriseForm.invalid) {
      this.enterpriseForm.markAllAsTouched();

      return;
    }

    const raw = this.enterpriseForm.getRawValue();
    const values: EnterpriseEditableFields = {
      ...raw,
      tax_identifier: raw.tax_identifier || null,
      registration_identifier: raw.registration_identifier || null,
      legal_address: raw.legal_address || null,
      postal_address: raw.postal_address || null,
      contact_details: raw.contact_details || null,
      payment_details: raw.payment_details || null,
      logo_url: raw.logo_url || null,
    };
    this.save(this.store.saveEnterprise(values), this.enterpriseForm, record => this.resetEnterprise(record));
  }

  saveAccounting(): void {
    if (this.accountingForm.invalid) {
      this.accountingForm.markAllAsTouched();

      return;
    }

    const raw = this.accountingForm.getRawValue();
    const values: AccountingFields = {
      ...raw,
      accounting_timezone: raw.accounting_timezone.trim(),
      changes_locked_through: raw.changes_locked_through || null,
    };
    this.save(this.store.saveAccounting(values), this.accountingForm, record => this.resetAccounting(record));
  }

  saveNegative(): void {
    if (this.negativeForm.disabled) {
      return;
    }

    this.save(this.store.saveNegative(this.negativeForm.getRawValue().allowed), this.negativeForm, () => {
      this.negativeForm.reset({ allowed: this.store.globalNegative()?.value ?? false });
    });
  }

  saveNumbering(editor: NumberingEditor): void {
    if (editor.form.invalid) {
      editor.form.markAllAsTouched();

      return;
    }

    this.save(this.store.saveNumbering(editor.record, editor.form.getRawValue()), editor.form, record => {
      editor.record = record;
      editor.form.reset(record);
    });
  }

  private resetNumbering(records: DocumentNumbering[]): void {
    this.numbering.set(createNumberingEditors(records));
  }

  private resetEnterprise(record: EnterpriseSettings): void {
    const values = this.enterpriseForm.getRawValue();
    for (const field of ENTERPRISE_FIELDS) {
      values[field.key] = record[field.key] ?? '';
    }
    this.enterpriseForm.reset(values);
  }

  private resetAccounting(record: AccountingSettings): void {
    this.accountingForm.reset(
      { ...record, changes_locked_through: record.changes_locked_through ?? '' },
      { emitEvent: false },
    );
    this.costEnabled.set(record.cost_accounting_enabled);
  }

  private syncNegativeControl(): void {
    if (this.negativeUnavailable()) {
      this.negativeForm.controls.allowed.disable();
    } else {
      this.negativeForm.controls.allowed.enable();
    }
  }

  private save<T>(request: Observable<T>, form: AbstractControl, apply: (record: T) => void): void {
    if (form.disabled) {
      return;
    }

    form.disable({ emitEvent: false });
    request
      .pipe(
        finalize(() => {
          form.enable({ emitEvent: false });
          this.syncNegativeControl();
        }),
      )
      .subscribe(record => {
        this.store.dismissValidation();
        apply(record);
      });
  }
}
