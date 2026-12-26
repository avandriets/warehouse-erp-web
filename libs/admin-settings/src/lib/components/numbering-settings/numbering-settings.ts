import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { UIStateStatus } from '@warehouse/shared';
import { UIStateContainerComponent } from '@warehouse/shared';

import type { NumberingEditor } from '../../types';

@Component({
  selector: 'admin-numbering-settings',
  imports: [ReactiveFormsModule, UIStateContainerComponent, MatButtonModule, MatFormFieldModule, MatInputModule],
  templateUrl: './numbering-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NumberingSettingsSection {
  readonly state = input.required<UIStateStatus<string>>();
  readonly actionError = input<string | null>(null);
  readonly editors = input.required<NumberingEditor[]>();
  readonly reloadRequested = output<void>();
  readonly errorDismissed = output<void>();
  readonly saveRequested = output<NumberingEditor>();

  documentLabel(type: string): string {
    return type
      .toLowerCase()
      .split('_')
      .map(word => word[0].toUpperCase() + word.slice(1))
      .join(' ');
  }
}
