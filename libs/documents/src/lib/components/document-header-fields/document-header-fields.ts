import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';

import type { DocumentForm, DocumentReferences, StockDocument } from '../../types';
import { clearDocumentControl } from '../../util';

@Component({
  selector: 'erp-document-header-fields',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './document-header-fields.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentHeaderFields implements OnInit {
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  readonly form = input.required<DocumentForm>();
  readonly references = input.required<DocumentReferences>();
  readonly writeOff = input(false);
  readonly busy = input(false);
  readonly record = input<StockDocument | null>(null);
  readonly clearControl = clearDocumentControl;

  ngOnInit(): void {
    this.form()
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.changeDetector.markForCheck());
  }

  hasReference(collection: 'warehouses' | 'products' | 'reasons', id: string): boolean {
    return this.references()[collection].some(item => item.id === id);
  }
}
