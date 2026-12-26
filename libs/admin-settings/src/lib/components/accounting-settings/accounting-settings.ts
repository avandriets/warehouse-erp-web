import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { ReferenceOption, UIStateStatus } from '@warehouse/shared';
import { SingleSelect, UIStateContainerComponent } from '@warehouse/shared';

import type { AccountingForm } from '../../types';

@Component({
  selector: 'admin-accounting-settings',
  imports: [
    ReactiveFormsModule,
    UIStateContainerComponent,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    SingleSelect,
  ],
  templateUrl: './accounting-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountingSettingsSection {
  readonly state = input.required<UIStateStatus<string>>();
  readonly actionError = input<string | null>(null);
  readonly form = input.required<AccountingForm>();
  readonly currencies = input.required<ReferenceOption[]>();
  readonly currenciesState = input.required<UIStateStatus<string>>();
  readonly reloadRequested = output<void>();
  readonly errorDismissed = output<void>();
  readonly saveRequested = output<void>();
  readonly retryCurrencies = output<void>();
}
