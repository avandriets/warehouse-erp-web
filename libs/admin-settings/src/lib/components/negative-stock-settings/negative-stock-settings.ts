import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import type { UIStateStatus } from '@warehouse/shared';
import { UIStateContainerComponent } from '@warehouse/shared';

import type { NegativeStockForm } from '../../types';

@Component({
  selector: 'admin-negative-stock-settings',
  imports: [ReactiveFormsModule, UIStateContainerComponent, MatButtonModule, MatCheckboxModule],
  templateUrl: './negative-stock-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NegativeStockSettingsSection {
  readonly state = input.required<UIStateStatus<string>>();
  readonly actionError = input<string | null>(null);
  readonly form = input.required<NegativeStockForm>();
  readonly unavailable = input(false);
  readonly scopedNegative = input(false);
  readonly reloadRequested = output<void>();
  readonly errorDismissed = output<void>();
  readonly saveRequested = output<void>();
}
