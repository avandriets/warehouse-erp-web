import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, ViewContainerRef } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import type { PageEvent } from '@angular/material/paginator';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PageLayout, QueryParamSearch, UIStateContainerComponent } from '@warehouse/shared';
import type { Observable } from 'rxjs';
import { distinctUntilChanged, switchMap } from 'rxjs';

import { MASTER_DATA_CONFIG } from '../../../../config';
import { AdjustmentReasonsApiService } from '../../../../data-access/services';
import { AdjustmentReasonsStore } from '../../../../data-access/stores';
import type { AdjustmentOperation, AdjustmentReason, AdjustmentReasonsQuery } from '../../../../types';
import { ADJUSTMENT_OPERATION_LABELS } from '../../../../types';
import { directoryPageParams, directoryQuery, sameDirectoryQuery } from '../../../../util';
import { DeleteReasonDialog } from '../../components';

@Component({
  selector: 'md-adjustment-reasons',
  providers: [AdjustmentReasonsApiService, AdjustmentReasonsStore],
  imports: [
    PageLayout,
    UIStateContainerComponent,
    QueryParamSearch,
    RouterLink,
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    MatPaginatorModule,
    MatTableModule,
  ],
  templateUrl: './adjustment-reasons.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdjustmentReasons {
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly dialog = inject(MatDialog);
  private readonly store = inject(AdjustmentReasonsStore);
  private readonly config = inject(MASTER_DATA_CONFIG);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly requestParams = computed<AdjustmentReasonsQuery>(() => {
    const params = this.params();

    return {
      ...directoryQuery(params),
    };
  });

  readonly actionError = this.store.actionError;
  readonly state = computed(() => ({
    ...this.store.entityState(),
    pending: this.store.entityState().pending || this.store.saving(),
  }));
  readonly records = this.store.entities;
  readonly labels = ADJUSTMENT_OPERATION_LABELS;
  readonly displayedColumns = ['code', 'name', 'operation', 'status', 'actions'];
  readonly pageSizeOptions = [10, 25, 50, 100];
  readonly offset = computed(() => this.requestParams().offset);
  readonly pageSize = computed(() => this.requestParams().limit);
  readonly pageIndex = computed(() => Math.floor(this.offset() / this.pageSize()));
  readonly total = computed(() => this.store.pagination().total ?? 0);
  readonly canCreate = computed(() => this.config.hasPermission('catalog.create'));
  readonly canEdit = computed(() => this.config.hasPermission('catalog.edit'));
  readonly status = new FormControl('true', { nonNullable: true });

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const active = params.get('active');
      this.status.setValue(active === 'false' || active === 'all' ? active : 'true', { emitEvent: false });
    });
    this.status.valueChanges.pipe(takeUntilDestroyed()).subscribe(active => {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { active: active === 'true' ? null : active, offset: null },
        queryParamsHandling: 'merge',
      });
    });
    toObservable(this.requestParams)
      .pipe(
        distinctUntilChanged(sameDirectoryQuery),
        switchMap(query => {
          this.store.reset();

          return this.loadQuery(query);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  operationLabel(operation: AdjustmentOperation): string {
    return this.labels[operation];
  }

  load(): void {
    this.loadQuery(this.requestParams()).subscribe();
  }

  page(event: PageEvent): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: directoryPageParams(event),
      queryParamsHandling: 'merge',
    });
  }

  archive(record: AdjustmentReason): void {
    if (this.state().pending || !this.canEdit() || !record.active || this.dialog.openDialogs.length > 0) {
      return;
    }

    this.dialog
      .open<DeleteReasonDialog, AdjustmentReason, AdjustmentReason>(DeleteReasonDialog, {
        data: record,
        width: '480px',
        maxWidth: '95vw',
        viewContainerRef: this.viewContainerRef,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(saved => {
        if (saved) {
          this.refreshAfterStatusChange();
        }
      });
  }

  restore(record: AdjustmentReason): void {
    if (this.state().pending || !this.canEdit() || record.active || this.dialog.openDialogs.length > 0) {
      return;
    }

    this.store
      .update({ id: record.id, payload: { active: true } })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.refreshAfterStatusChange();
      });
  }

  dismissActionError(): void {
    this.store.dismissActionError();
  }

  private refreshAfterStatusChange(): void {
    if (this.requestParams().active !== undefined && this.records().length === 1 && this.offset() > 0) {
      void this.page({ pageIndex: this.pageIndex() - 1, pageSize: this.pageSize(), length: this.total() });
    } else {
      this.loadQuery(this.requestParams()).subscribe();
    }
  }

  private loadQuery(query: AdjustmentReasonsQuery): Observable<unknown> {
    return this.store.load(query).pipe(takeUntilDestroyed(this.destroyRef));
  }
}
