import { computed, inject, InjectionToken } from '@angular/core';
import { patchState, signalStore, type, withComputed, withMethods, withState } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import type { EntityDataFailure, EntityDataSuccess } from '@warehouse/shared';
import { apiError, withEntityData, withEntityNotifications } from '@warehouse/shared';
import { map, tap } from 'rxjs';

import type { Product, ProductCreate, ProductsQuery, ProductUpdate } from '../../types';
import { ProductsApiService } from '../services';

export const PRODUCT_UPDATE_MESSAGE = new InjectionToken<string>('Product update notification', {
  factory: () => 'Product saved.',
});

const productsEvents = eventGroup({
  source: 'Products API',
  events: {
    loadFailed: type<EntityDataFailure>(),
    retrieveFailed: type<EntityDataFailure>(),
    createFailed: type<EntityDataFailure>(),
    updateFailed: type<EntityDataFailure>(),
    created: type<EntityDataSuccess<Product>>(),
    updated: type<EntityDataSuccess<Product>>(),
  },
});

export const ProductsStore = signalStore(
  withState({ searchResultIds: [] as string[], retainedProductIds: [] as string[] }),
  withEntityData<Product, ProductCreate, ProductsQuery, ProductUpdate>({
    adapter: () => {
      const api = inject(ProductsApiService);

      return {
        load: query => api.list(query).pipe(map(({ items, total }) => ({ entities: items, pagination: { total } }))),
        getById: id => api.get(String(id)),
        create: payload =>
          api.create({
            ...payload,
            code: payload.code.trim(),
            name: payload.name.trim(),
            description: payload.description?.trim() || null,
            brand: payload.brand?.trim() || null,
          }),
        update: (id, payload) =>
          api.update(String(id), {
            ...payload,
            ...(payload.brand === undefined ? {} : { brand: payload.brand?.trim() ?? '' }),
            ...(payload.name === undefined ? {} : { name: payload.name.trim() }),
            ...(payload.description === undefined ? {} : { description: payload.description?.trim() ?? '' }),
          }),
      };
    },
    load: { pageParams: (query, offset, limit) => ({ ...query, offset, limit }) },
    events: productsEvents,
    errorMessage: apiError,
    errors: {
      load: 'Could not load products.',
      getById: 'Could not load the product.',
      create: 'Could not create the product.',
      update: 'Could not update the product.',
      remove: 'Could not archive the product.',
    },
  }),
  withComputed(store => ({
    searchResults: computed(() =>
      store.searchResultIds().flatMap(id => (store.entityMap()[id] ? [store.entityMap()[id]] : [])),
    ),
    referenceState: computed(() => {
      const operations = store.retainedProductIds().map(id => store.entityOperations()[id]);
      const failure = operations.find(operation => operation?.status === 'error')?.error;

      return {
        ...store.entityState(),
        empty: false,
        pending: store.loading() || operations.some(operation => operation?.status === 'pending'),
        rejected: !!store.error() || !!failure,
        err: store.error() || failure || null,
      };
    }),
  })),
  withMethods(store => {
    const prune = (): void => {
      const retained = new Set([...store.retainedProductIds(), ...store.searchResultIds()]);
      store.removeMany(
        store
          .entities()
          .filter(product => !retained.has(product.id))
          .map(product => product.id),
      );
    };
    const resolveRetained = (retry = false): void => {
      if (!store.loaded()) {
        return;
      }

      for (const id of store.retainedProductIds()) {
        if (!store.entityById(id) && !store.isEntityPending(id) && (retry || !store.operationById(id))) {
          store.getById(id).subscribe(() => prune());
        }
      }
    };

    return {
      retainProducts(ids: readonly string[]): void {
        patchState(store, { retainedProductIds: [...new Set(ids.filter(Boolean))] });
        prune();
        resolveRetained();
      },
      searchProducts(query: string) {
        return store
          .load({ q: query.trim() || undefined, active: true, limit: 25, offset: 0 }, { merge: 'upsert' })
          .pipe(
            tap(page => {
              patchState(store, { searchResultIds: page.entities.map(product => product.id) });
              prune();
              resolveRetained();
            }),
          );
      },
      retryRetainedProducts: (): void => resolveRetained(true),
    };
  }),
  withEntityNotifications(productsEvents, () => ({
    created: 'Product created.',
    updated: inject(PRODUCT_UPDATE_MESSAGE),
  })),
);
