import type { FormControl, FormGroup } from '@angular/forms';

import type { DocumentNumbering } from './settings';

export interface NumberingEditor {
  record: DocumentNumbering;
  form: FormGroup<{
    prefix: FormControl<string>;
    numeric_width: FormControl<number>;
  }>;
}

import type { AccountingFields, EnterpriseEditableFields } from './settings';

export type EnterpriseForm = FormGroup<{ [K in keyof EnterpriseEditableFields]: FormControl<string> }>;

export type AccountingForm = FormGroup<{
  currency_id: FormControl<string | null>;
  cost_accounting_enabled: FormControl<boolean>;
  cost_valuation_method: FormControl<AccountingFields['cost_valuation_method']>;
  changes_locked_through: FormControl<string>;
  accounting_timezone: FormControl<string>;
  vat_enabled: FormControl<boolean>;
  price_entry_mode: FormControl<AccountingFields['price_entry_mode']>;
}>;

export type NegativeStockForm = FormGroup<{ allowed: FormControl<boolean> }>;

export interface EnterpriseField {
  key: keyof EnterpriseEditableFields;
  label: string;
  nullable: boolean;
  multiline?: boolean;
}
