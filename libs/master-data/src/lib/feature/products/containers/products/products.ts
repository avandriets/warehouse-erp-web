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
import type { UIStateStatus } from '@warehouse/shared';
import {
  combineUIStates,
  PageLayout,
  QueryParamSearch,
  SingleSelect,
  UIStateContainerComponent,
} from '@warehouse/shared';
import type { Observable } from 'rxjs';
import { distinctUntilChanged, switchMap } from 'rxjs';

import { MASTER_DATA_CONFIG } from '../../../../config';
import { CategoriesApiService, ProductsApiService } from '../../../../data-access/services';
import { CategoriesStore, ProductsStore } from '../../../../data-access/stores';
import type { Product, ProductsQuery } from '../../../../types';
import { directoryPageParams, directoryQuery, sameDirectoryQuery } from '../../../../util';
import { DeleteProductDialog } from '../../components';

@Component({
  selector: 'md-products',
  providers: [ProductsApiService, ProductsStore, CategoriesApiService, CategoriesStore],
  imports: [
    SingleSelect,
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
  templateUrl: './products.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Products {
  readonly categories = inject(CategoriesStore);
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly dialog = inject(MatDialog);
  private readonly store = inject(ProductsStore);
  private readonly config = inject(MASTER_DATA_CONFIG);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly requestParams = computed<ProductsQuery>(() => {
    const params = this.params();

    return {
      ...directoryQuery(params),
      category_id: params.get('category_id') || undefined,
    };
  });

  readonly actionError = this.store.actionError;
  readonly state = computed<UIStateStatus<string>>(() => {
    const products = this.store.entityState();

    return {
      ...combineUIStates(products, this.categories.entityState()),
      pending: products.pending || this.categories.entityState().pending || this.store.saving(),
      empty: products.empty,
    };
  });
  readonly records = this.store.entities;
  readonly displayedColumns = ['code', 'name', 'category', 'unit', 'status', 'actions'];
  readonly pageSizeOptions = [10, 25, 50, 100];
  readonly offset = computed(() => this.requestParams().offset);
  readonly pageSize = computed(() => this.requestParams().limit);
  readonly pageIndex = computed(() => Math.floor(this.offset() / this.pageSize()));
  readonly total = computed(() => this.store.pagination().total ?? 0);
  readonly canCreate = computed(() => this.config.hasPermission('catalog.create'));
  readonly status = new FormControl('true', { nonNullable: true });
  readonly category = new FormControl<string | null>(null);

  constructor() {
    this.categories.loadAll({ limit: 100, offset: 0 }).subscribe();
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const active = params.get('active');
      if (this.category.value !== params.get('category_id')) {
        this.category.setValue(params.get('category_id'), { emitEvent: false });
      }
      this.status.setValue(active === 'false' || active === 'all' ? active : 'true', { emitEvent: false });
    });
    this.category.valueChanges.pipe(takeUntilDestroyed()).subscribe(categoryId => {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { category_id: categoryId, offset: null },
        queryParamsHandling: 'merge',
      });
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

  canEdit(): boolean {
    return this.config.hasPermission('catalog.edit');
  }

  load(): void {
    if (!this.categories.entityState().resolved) {
      this.categories.loadAll({ limit: 100, offset: 0 }).subscribe();
    }
    this.loadQuery(this.requestParams()).subscribe();
  }

  page(event: PageEvent): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: directoryPageParams(event),
      queryParamsHandling: 'merge',
    });
  }

  archive(record: Product): void {
    if (this.state().pending || !this.canEdit() || !record.active || this.dialog.openDialogs.length > 0) {
      return;
    }

    this.dialog
      .open<DeleteProductDialog, Product, Product>(DeleteProductDialog, {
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

  restore(record: Product): void {
    if (this.state().pending || !this.canEdit() || record.active || this.dialog.openDialogs.length > 0) {
      return;
    }

    this.store
      .update({ id: record.id, payload: { active: true } })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshAfterStatusChange());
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

  private loadQuery(query: ProductsQuery): Observable<unknown> {
    return this.store.load(query).pipe(takeUntilDestroyed(this.destroyRef));
  }
}
