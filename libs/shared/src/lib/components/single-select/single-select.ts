import type { OnChanges, SimpleChanges } from '@angular/core';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  forwardRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { ControlValueAccessor, ValidationErrors, Validator } from '@angular/forms';
import { FormControl, NG_VALIDATORS, NG_VALUE_ACCESSOR, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import type { ReferenceOption } from '../../types';

/** Searchable reference selector: the form stores a scalar value, the input displays a label. */
@Component({
  selector: 'ui-single-select',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SingleSelect), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => SingleSelect), multi: true },
  ],
  imports: [
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './single-select.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class SingleSelect<T extends ReferenceOption = ReferenceOption>
  implements ControlValueAccessor, Validator, OnChanges
{
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly showLabel = input(true);
  readonly serverSearch = input(false);
  readonly candidates = input<readonly T[] | null>(null);
  readonly disabledValues = input<ReadonlySet<string>>(new Set());
  readonly items = input<readonly T[]>([]);
  readonly bindValue = input<keyof T>('id');
  readonly bindLabel = input<keyof T>('name');
  readonly searchFields = input<readonly (keyof T)[]>(['code', 'name']);
  readonly label = input.required<string>();
  readonly clearLabel = input('Clear selection');
  readonly hint = input('');
  readonly errorMessage = input('Choose a record from the list.');
  readonly allowArchived = input(false);
  readonly required = input(false, { transform: booleanAttribute });
  readonly showError = input(false);
  readonly subscriptSizing = input<'fixed' | 'dynamic'>('fixed');
  readonly searchRequested = output<string>();
  readonly selectionChanged = output<string | null>();
  private selectedValue: string | null = null;
  private readonly query = signal('');
  private onChange: (value: string | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private onValidatorChange: () => void = () => undefined;
  readonly searchControl = new FormControl<T | string | null>(null);
  readonly options = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();

    return (this.candidates() ?? this.items()).filter(
      item =>
        item.active &&
        (!this.disabledValues().has(this.itemValue(item)) || this.itemValue(item) === this.selectedValue) &&
        (this.serverSearch() ||
          this.searchFields()
            .map(field => String(item[field]))
            .join(' ')
            .toLocaleLowerCase()
            .includes(query)),
    );
  });
  readonly errorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.showError(),
  };
  readonly displayValue = (value: T | string | null): string =>
    typeof value === 'string' ? value : value ? this.itemLabel(value) : '';

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['items'] && !changes['bindValue'] && !changes['bindLabel'] && !changes['allowArchived']) {
      return;
    }

    if (typeof this.searchControl.value !== 'string') {
      this.searchControl.setValue(this.items().find(item => this.itemValue(item) === this.selectedValue) ?? null, {
        emitEvent: false,
      });
    }
    this.onValidatorChange();
  }

  search(value: string): void {
    this.query.set(value);
    this.selectedValue = null;
    this.onChange(this.selectedValue);
    this.selectionChanged.emit(null);
    if (this.serverSearch()) {
      this.searchRequested.emit(value);
    }
    this.onValidatorChange();
  }

  select(item: T): void {
    this.selectedValue = this.itemValue(item);
    this.query.set('');
    this.onChange(this.selectedValue);
    this.selectionChanged.emit(this.selectedValue);
    this.onTouched();
    this.onValidatorChange();
    this.changeDetector.markForCheck();
  }

  showOptions(): void {
    this.query.set('');
    if (this.serverSearch()) {
      this.searchRequested.emit('');
    }
  }

  touched(): void {
    this.onTouched();
    this.changeDetector.markForCheck();
  }

  clear(): void {
    this.searchControl.setValue(null);
    this.search('');
    this.onTouched();
  }

  writeValue(value: string | null): void {
    this.selectedValue = value || null;
    this.query.set('');
    this.searchControl.setValue(this.items().find(item => this.itemValue(item) === value) ?? null, {
      emitEvent: false,
    });
    this.changeDetector.markForCheck();
  }

  registerOnChange(callback: (value: string | null) => void): void {
    this.onChange = callback;
  }

  registerOnTouched(callback: () => void): void {
    this.onTouched = callback;
  }

  registerOnValidatorChange(callback: () => void): void {
    this.onValidatorChange = callback;
  }

  setDisabledState(disabled: boolean): void {
    if (disabled) {
      this.searchControl.disable({ emitEvent: false });
    } else {
      this.searchControl.enable({ emitEvent: false });
    }
    this.changeDetector.markForCheck();
  }

  validate(): ValidationErrors | null {
    const selected = this.items().find(item => this.itemValue(item) === this.selectedValue);
    const invalid =
      (typeof this.searchControl.value === 'string' && !!this.searchControl.value.trim()) ||
      (!!this.selectedValue && (!selected || (!selected.active && !this.allowArchived())));

    return invalid ? { referenceSelection: true } : null;
  }

  private itemValue(item: T): string {
    return String(item[this.bindValue()]);
  }

  private itemLabel(item: T): string {
    return String(item[this.bindLabel()]);
  }
}
