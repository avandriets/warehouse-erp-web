import { FormControl, FormGroup, Validators } from '@angular/forms';

import type {
  AccountingFields,
  AccountingForm,
  DocumentNumbering,
  EnterpriseField,
  EnterpriseForm,
  NegativeStockForm,
  NumberingEditor,
} from '../types';

export const ENTERPRISE_FIELDS: readonly EnterpriseField[] = [
  { key: 'legal_name', label: 'Legal name', nullable: false },
  { key: 'display_name', label: 'Display name', nullable: false },
  { key: 'tax_identifier', label: 'Tax identifier number', nullable: true },
  { key: 'registration_identifier', label: 'Registration identifier number', nullable: true },
  { key: 'legal_address', label: 'Legal address', nullable: true, multiline: true },
  { key: 'postal_address', label: 'Postal address', nullable: true, multiline: true },
  { key: 'contact_details', label: 'Contact details', nullable: true, multiline: true },
  { key: 'payment_details', label: 'Payment / bank details', nullable: true, multiline: true },
  { key: 'logo_url', label: 'Logo URL (HTTPS)', nullable: true },
];

export function createEnterpriseForm(): EnterpriseForm {
  return new FormGroup({
    legal_name: new FormControl('', { nonNullable: true, validators: Validators.maxLength(255) }),
    display_name: new FormControl('', { nonNullable: true, validators: Validators.maxLength(255) }),
    tax_identifier: new FormControl('', { nonNullable: true }),
    registration_identifier: new FormControl('', { nonNullable: true }),
    legal_address: new FormControl('', { nonNullable: true }),
    postal_address: new FormControl('', { nonNullable: true }),
    contact_details: new FormControl('', { nonNullable: true }),
    payment_details: new FormControl('', { nonNullable: true }),
    logo_url: new FormControl('', { nonNullable: true, validators: Validators.pattern(/^https:\/\/[^\s]+$/) }),
  });
}

export function createAccountingForm(): AccountingForm {
  return new FormGroup({
    currency_id: new FormControl<string | null>(null),
    cost_accounting_enabled: new FormControl(false, { nonNullable: true }),
    cost_valuation_method: new FormControl<AccountingFields['cost_valuation_method']>('MOVING_WEIGHTED_AVERAGE', {
      nonNullable: true,
    }),
    changes_locked_through: new FormControl('', {
      nonNullable: true,
      validators: Validators.pattern(/^\d{4}-\d{2}-\d{2}$/),
    }),
    accounting_timezone: new FormControl('UTC', { nonNullable: true, validators: Validators.required }),
    vat_enabled: new FormControl(false, { nonNullable: true }),
    price_entry_mode: new FormControl<AccountingFields['price_entry_mode']>('TAX_EXCLUSIVE', { nonNullable: true }),
  });
}

export function createNegativeStockForm(): NegativeStockForm {
  return new FormGroup({ allowed: new FormControl(false, { nonNullable: true }) });
}

export function createNumberingEditors(records: DocumentNumbering[]): NumberingEditor[] {
  return records.map(record => ({
    record,
    form: new FormGroup({
      prefix: new FormControl(record.prefix, { nonNullable: true, validators: Validators.maxLength(32) }),
      numeric_width: new FormControl(record.numeric_width, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(1), Validators.max(18), Validators.pattern(/^\d+$/)],
      }),
    }),
  }));
}
