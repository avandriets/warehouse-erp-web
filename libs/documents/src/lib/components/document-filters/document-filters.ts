import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import type { FormControl } from '@angular/forms';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { QueryParamSearch } from '@warehouse/shared';

import type { DocumentFiltersForm, WarehouseReference } from '../../types';
import { clearDocumentControl } from '../../util';

@Component({
  selector: 'erp-document-filters',
  imports: [
    QueryParamSearch,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './document-filters.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentFilters {
  readonly form = input.required<DocumentFiltersForm>();
  readonly warehouses = input.required<WarehouseReference[]>();
  readonly busy = input(false);
  readonly failed = input(false);
  readonly total = input(0);
  readonly hasFilters = input(false);
  readonly hasAdvancedFilters = input(false);
  readonly expanded = model(false);
  readonly changed = output<void>();
  readonly resetRequested = output<void>();

  clearControl(control: FormControl<string>): void {
    if (!this.busy()) {
      clearDocumentControl(control);
    }
  }
}
