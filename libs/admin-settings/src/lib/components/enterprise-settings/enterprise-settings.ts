import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { UIStateStatus } from '@warehouse/shared';
import { UIStateContainerComponent } from '@warehouse/shared';

import type { EnterpriseForm } from '../../types';
import { ENTERPRISE_FIELDS } from '../../util';

@Component({
  selector: 'admin-enterprise-settings',
  imports: [ReactiveFormsModule, UIStateContainerComponent, MatButtonModule, MatFormFieldModule, MatInputModule],
  templateUrl: './enterprise-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnterpriseSettingsSection {
  readonly state = input.required<UIStateStatus<string>>();
  readonly actionError = input<string | null>(null);
  readonly form = input.required<EnterpriseForm>();
  readonly reloadRequested = output<void>();
  readonly errorDismissed = output<void>();
  readonly saveRequested = output<void>();
  readonly fields = ENTERPRISE_FIELDS;
}
