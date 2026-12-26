import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { PageEvent } from '@angular/material/paginator';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';

import type { DocumentHeader, WarehouseReference } from '../../types';

@Component({
  selector: 'erp-document-table',
  imports: [DatePipe, RouterLink, MatPaginatorModule, MatTableModule, MatTooltipModule],
  templateUrl: './document-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentTable {
  readonly rows = input.required<DocumentHeader[]>();
  readonly warehouses = input.required<WarehouseReference[]>();
  readonly total = input(0);
  readonly limit = input(50);
  readonly offset = input(0);
  readonly busy = input(false);
  readonly emptyTitle = input('');
  readonly emptyDescription = input('');
  readonly pageChanged = output<PageEvent>();
  readonly columns = ['number', 'document_date', 'warehouse', 'status', 'comment'];

  warehouseName(id: string): string {
    return this.warehouses().find(item => item.id === id)?.name ?? id;
  }
}
