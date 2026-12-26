import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, ViewContainerRef } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { UIStateStatus } from '@warehouse/shared';
import { confirmUnsavedChanges, entityEditorState, PageLayout, UIStateContainerComponent } from '@warehouse/shared';
import { distinctUntilChanged, finalize, map } from 'rxjs';

import { MASTER_DATA_CONFIG } from '../../../../config';
import { CurrenciesApiService } from '../../../../data-access/services';
import { CurrenciesStore } from '../../../../data-access/stores';
import type { Currency, CurrencyRoundingMode } from '../../../../types';
import { CURRENCY_ROUNDING_LABELS, CURRENCY_ROUNDING_MODES } from '../../../../types';
import { DeleteCurrencyDialog } from '../../components';

@Component({
  selector: 'md-currency-editor',
  providers: [CurrenciesApiService, CurrenciesStore],
  imports: [
    PageLayout,
    RouterLink,
    UIStateContainerComponent,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './currency-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CurrencyEditor {
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly dialog = inject(MatDialog);
  private readonly store = inject(CurrenciesStore);
  private readonly config = inject(MASTER_DATA_CONFIG);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });

  readonly editing = this.route.snapshot.data['mode'] === 'edit';
  readonly id = computed(() => this.params().get('id') ?? '');
  readonly labels = CURRENCY_ROUNDING_LABELS;
  readonly roundingModes = CURRENCY_ROUNDING_MODES;
  readonly record = computed(() => this.store.entityById(this.id()));
  readonly canManage = computed(() => this.config.hasPermission('settings.manage'));
  readonly state = computed<UIStateStatus<string>>(() =>
    entityEditorState({
      editing: this.editing,
      exists: !!this.store.entityById(this.id()),
      operation: this.store.operationById(this.id()),
      saving: this.store.saving(),
    }),
  );
  readonly actionError = computed(() => (this.state().rejected ? null : this.store.actionError()));
  readonly form = new FormGroup({
    code: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.pattern(/^[A-Za-z]{3}$/),
        Validators.maxLength(3),
      ],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)],
    }),
    symbol: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(32)],
    }),
    display_decimal_places: new FormControl(2, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(9), Validators.pattern(/^\d$/)],
    }),
    rounding_decimal_places: new FormControl(2, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(9), Validators.pattern(/^\d$/)],
    }),
    rounding_mode: new FormControl<CurrencyRoundingMode>('HALF_UP', {
      nonNullable: true,
      validators: Validators.required,
    }),
  });

  constructor() {
    this.route.paramMap
      .pipe(
        map(params => params.get('id')),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.load());
  }

  load(): void {
    this.store.reset();
    this.resetForm();
    if (this.editing) {
      this.store.getById(this.id()).subscribe(record => this.fillForm(record));
    }
  }

  dismissActionError(): void {
    this.store.dismissActionError();
  }

  save(): void {
    if (this.state().pending || !this.state().resolved || this.form.invalid) {
      this.form.markAllAsTouched();

      return;
    }

    const values = this.form.getRawValue();
    const record = this.store.entityById(this.id());
    if (this.editing && !record) {
      return;
    }

    this.form.disable({ emitEvent: false });
    const request = record
      ? this.store.update({
          id: record.id,
          payload: {
            name: values.name,
            symbol: values.symbol.trim(),
            display_decimal_places: values.display_decimal_places,
            rounding_decimal_places: values.rounding_decimal_places,
            rounding_mode: values.rounding_mode,
          },
        })
      : this.store.create({ ...values, active: true });
    request.pipe(finalize(() => this.applyFormLocks())).subscribe(() => {
      this.form.markAsPristine();
      this.back();
    });
  }

  archive(record: Currency): void {
    if (this.state().pending || !this.canManage() || !record.active || this.dialog.openDialogs.length > 0) {
      return;
    }

    this.dialog
      .open<DeleteCurrencyDialog, Currency, Currency>(DeleteCurrencyDialog, {
        data: record,
        width: '480px',
        maxWidth: '95vw',
        viewContainerRef: this.viewContainerRef,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(saved => {
        if (saved) {
          this.store.upsert(saved);
        }
      });
  }

  restore(record: Currency): void {
    if (this.state().pending || !this.canManage() || record.active || this.dialog.openDialogs.length > 0) {
      return;
    }

    this.store
      .update({ id: record.id, payload: { active: true } })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  canLeave(): boolean {
    return confirmUnsavedChanges(
      this.form.dirty,
      this.store.saving() || this.dialog.openDialogs.some(dialog => dialog.disableClose),
    );
  }

  back(): void {
    void this.router.navigate(['.'], { relativeTo: this.route.parent, queryParamsHandling: 'preserve' });
  }

  private resetForm(): void {
    this.form.reset({
      code: '',
      name: '',
      symbol: '',
      display_decimal_places: 2,
      rounding_decimal_places: 2,
      rounding_mode: 'HALF_UP',
    });
    this.applyFormLocks();
  }

  private fillForm(record: Currency): void {
    this.form.reset(record);
    this.applyFormLocks();
  }

  private applyFormLocks(): void {
    this.form.enable({ emitEvent: false });
    if (this.editing) {
      this.form.controls.code.disable({ emitEvent: false });
    }
  }
}
