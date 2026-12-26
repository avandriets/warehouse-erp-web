import { DatePipe } from '@angular/common';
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
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PageLayout, QueryParamSearch, UIStateContainerComponent } from '@warehouse/shared';
import type { Observable } from 'rxjs';
import { distinctUntilChanged, switchMap } from 'rxjs';

import { MASTER_DATA_CONFIG } from '../../../../config';
import { CurrenciesApiService } from '../../../../data-access/services';
import { CurrenciesStore, CurrencyRatesStore } from '../../../../data-access/stores';
import type { CurrenciesQuery, Currency, CurrencyRate } from '../../../../types';
import { directoryPageParams, directoryQuery, sameDirectoryQuery } from '../../../../util';
import { DeleteCurrencyDialog } from '../../components';

@Component({
  selector: 'md-currencies',
  providers: [CurrenciesApiService, CurrenciesStore, CurrencyRatesStore],
  imports: [
    DatePipe,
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
    MatTooltipModule,
  ],
  templateUrl: './currencies.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Currencies {
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly dialog = inject(MatDialog);
  private readonly store = inject(CurrenciesStore);
  private readonly ratesStore = inject(CurrencyRatesStore);
  private readonly config = inject(MASTER_DATA_CONFIG);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly requestParams = computed<CurrenciesQuery>(() => {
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
  readonly ratesState = this.ratesStore.state;
  readonly ratesError = this.ratesStore.actionError;
  readonly rates = this.ratesStore.data;
  readonly displayedColumns = ['code', 'name', 'symbol', 'rate', 'status', 'actions'];
  readonly pageSizeOptions = [10, 25, 50, 100];
  readonly offset = computed(() => this.requestParams().offset);
  readonly pageSize = computed(() => this.requestParams().limit);
  readonly pageIndex = computed(() => Math.floor(this.offset() / this.pageSize()));
  readonly total = computed(() => this.store.pagination().total ?? 0);
  readonly canCreate = computed(() => this.config.hasPermission('settings.manage'));
  readonly canEdit = computed(() => this.config.hasPermission('settings.manage'));
  readonly status = new FormControl('true', { nonNullable: true });

  constructor() {
    this.loadRatesOverview();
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

  loadRatesOverview(): void {
    if (this.ratesState().pending) {
      return;
    }

    this.ratesStore.dismissActionError();
    this.ratesStore.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  dismissRatesError(): void {
    this.ratesStore.dismissActionError();
  }

  downloadRates(): void {
    const overview = this.rates();
    if (!overview?.base_currency || !this.canEdit() || this.state().pending || this.ratesState().pending) {
      return;
    }

    this.ratesStore.save({ type: 'rates', base_currency_id: overview.base_currency.id }).subscribe();
  }

  rateFor(record: Currency): CurrencyRate | undefined {
    return this.rates()?.batch?.rates.find(rate => rate.quote_code === record.code);
  }

  load(): void {
    if (this.state().pending || this.ratesState().pending) {
      return;
    }

    this.loadRatesOverview();
    this.loadQuery(this.requestParams()).subscribe();
  }

  page(event: PageEvent): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: directoryPageParams(event),
      queryParamsHandling: 'merge',
    });
  }

  archive(record: Currency): void {
    if (
      this.state().pending ||
      !this.canEdit() ||
      !record.active ||
      this.dialog.openDialogs.length > 0 ||
      !(this.rates()?.base_currency?.id !== record.id)
    ) {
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
          this.refreshAfterStatusChange();
        }
      });
  }

  restore(record: Currency): void {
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

  private loadQuery(query: CurrenciesQuery): Observable<unknown> {
    return this.store.load(query).pipe(takeUntilDestroyed(this.destroyRef));
  }
}
