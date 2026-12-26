import type { ValidatorFn } from '@angular/forms';
import { FormArray, FormControl, FormGroup, Validators } from '@angular/forms';

import type {
  DocumentForm,
  DocumentFormValue,
  DocumentLineForm,
  DocumentLineInput,
  DocumentPayload,
  DocumentReferences,
  StockDocument,
} from '../types';
import { dateTimeValidator, decimalInput, decimalValidator, localDateTime, normalizeDecimal } from './document-values';

export function createDocumentLine(line?: DocumentLineInput): DocumentLineForm {
  return new FormGroup({
    id: new FormControl(line?.id ?? crypto.randomUUID(), { nonNullable: true }),
    product_id: new FormControl<string | null>(line?.product_id ?? null, Validators.required),
    quantity: new FormControl(decimalInput(line?.quantity ?? '1'), {
      nonNullable: true,
      validators: decimalValidator(),
    }),
    unit_id: new FormControl(line?.unit_id ?? '', { nonNullable: true, validators: Validators.required }),
    price: new FormControl(decimalInput(line?.price ?? '0'), { nonNullable: true, validators: decimalValidator(true) }),
  });
}

export function createDocumentForm(writeOff: boolean): DocumentForm {
  return new FormGroup({
    document_date: new FormControl(localDateTime(new Date().toISOString()), {
      nonNullable: true,
      validators: dateTimeValidator,
    }),
    warehouse_id: new FormControl('', { nonNullable: true, validators: Validators.required }),
    comment: new FormControl('', { nonNullable: true }),
    reason_id: new FormControl('', { nonNullable: true, validators: writeOff ? Validators.required : [] }),
    lines: new FormArray<DocumentLineForm>([]),
  });
}

export function clearDocumentControl(control: FormControl<string>): void {
  if (control.disabled) {
    return;
  }

  control.setValue('');
  control.markAsDirty();
  control.markAsTouched();
}

export function documentDraftError(
  values: DocumentFormValue,
  refs: DocumentReferences,
  writeOff: boolean,
): string | null {
  const warehouse = refs.warehouses.find(item => item.id === values.warehouse_id);
  const products = values.lines.map(line => line.product_id);
  if (new Set(products).size !== products.length) {
    return 'Each product can appear only once.';
  }

  if (!warehouse?.active || warehouse.address_storage_enabled) {
    return 'Select an active warehouse without address-based storage.';
  }

  for (const line of values.lines) {
    const product = refs.products.find(item => item.id === line.product_id);
    const unit = refs.units.find(item => item.id === line.unit_id);
    if (
      !product?.active ||
      !unit?.active ||
      product.storage_unit_id !== line.unit_id ||
      (product.policy.batch_expiry_required && warehouse.tracking_mode !== 'BATCH')
    ) {
      return 'Check product activity, stock units and warehouse batch tracking.';
    }
  }
  if (writeOff && !refs.reasons.some(reason => reason.id === values.reason_id && reason.active)) {
    return 'Select an active write-off reason.';
  }

  return null;
}

export function documentPayload(
  values: DocumentFormValue,
  writeOff: boolean,
  createId?: string,
  allowIncomplete = false,
): DocumentPayload {
  return {
    header: {
      ...(createId ? { id: createId } : {}),
      document_date:
        allowIncomplete && !Number.isFinite(new Date(values.document_date).getTime())
          ? values.document_date
          : new Date(values.document_date).toISOString(),
      warehouse_id: values.warehouse_id,
      comment: values.comment || null,
      ...(writeOff ? { reason_id: values.reason_id } : {}),
    },
    lines: values.lines.map((line, index) => ({
      id: line.id,
      product_id: line.product_id ?? '',
      quantity: normalizeDecimal(line.quantity),
      unit_id: line.unit_id,
      line_number: index + 1,
      ...(writeOff ? {} : { price: normalizeDecimal(line.price) }),
    })),
  };
}

export function editableStockDocument(document: StockDocument): DocumentPayload {
  const { header, lines } = document;

  return {
    header: {
      document_date: header.document_date,
      warehouse_id: header.warehouse_id,
      comment: header.comment,
      ...(header.reason_id ? { reason_id: header.reason_id } : {}),
    },
    lines: lines.map(line => ({
      id: line.id,
      product_id: line.product_id ?? '',
      quantity: line.quantity,
      unit_id: line.unit_id,
      line_number: line.line_number,
      ...(line.price === undefined ? {} : { price: line.price }),
    })),
  };
}

export const documentDateRangeValidator: ValidatorFn = control => {
  const from = control.get('date_from')?.value as string;
  const to = control.get('date_to')?.value as string;

  return from && to && from > to ? { dateRange: true } : null;
};
