import type { OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SingleSelect } from '@warehouse/shared';

import type { DocumentForm, DocumentReferences, ProductReference } from '../../types';
import { clearDocumentControl, decimalAmount, decimalSum } from '../../util';

@Component({
  selector: 'erp-document-lines-editor',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    SingleSelect,
    MatTooltipModule,
  ],
  templateUrl: './document-lines-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentLinesEditor implements OnInit {
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  readonly form = input.required<DocumentForm>();
  readonly productOptions = input.required<ProductReference[]>();
  readonly references = input.required<DocumentReferences>();
  readonly writeOff = input(false);
  readonly busy = input(false);
  readonly canEdit = input(false);
  readonly ready = input(false);
  readonly searchProducts = output<string>();
  readonly addLine = output<void>();
  readonly removeLine = output<number>();
  readonly productSelected = output<number>();
  private readonly warehouseId = signal('');
  readonly selectedProductIds = signal<ReadonlySet<string>>(new Set());
  readonly clearControl = clearDocumentControl;

  readonly availableProducts = computed(() => {
    const warehouse = this.references().warehouses.find(item => item.id === this.warehouseId());

    return this.productOptions().filter(
      product => !product.policy.batch_expiry_required || warehouse?.tracking_mode === 'BATCH',
    );
  });

  ngOnInit(): void {
    this.refreshSelection();
    this.form()
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.refreshSelection();
        this.changeDetector.markForCheck();
      });
  }

  unitName(id: string): string {
    const unit = this.references().units.find(item => item.id === id);

    return unit ? unit.symbol || unit.name : id || '—';
  }

  amount(index: number): string {
    const line = this.form().controls.lines.at(index).getRawValue();

    return decimalAmount(line.quantity, line.price);
  }

  totalAmount(): string {
    return decimalSum(this.form().controls.lines.controls.map((_, index) => this.amount(index)));
  }

  hasReference(collection: 'warehouses' | 'products' | 'reasons', id: string): boolean {
    return this.references()[collection].some(item => item.id === id);
  }

  private refreshSelection(): void {
    this.warehouseId.set(this.form().controls.warehouse_id.value);
    const selected = new Set(
      this.form()
        .controls.lines.controls.map(line => line.controls.product_id.value ?? '')
        .filter(Boolean),
    );
    const current = this.selectedProductIds();
    if (selected.size !== current.size || [...selected].some(id => !current.has(id))) {
      this.selectedProductIds.set(selected);
    }
  }
}
