import { computed, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { patchState, signalStore, type, withComputed, withMethods, withProps, withState } from '@ngrx/signals';
import { eventGroup, Events, withEventHandlers } from '@ngrx/signals/events';
import type { EntityDataSuccess } from '@warehouse/shared';
import { apiError, withEntityData, withRequestData } from '@warehouse/shared';
import { defer, EMPTY, filter, map, tap } from 'rxjs';

import type {
  AccountingFields,
  AccountingSettings,
  DocumentNumbering,
  EnterpriseEditableFields,
  EnterpriseSettings,
  NegativeStockValue,
  NumberingFields,
} from '../../types';
import { changedFields } from '../../util';
import { SettingsApiService } from '../services';

const events = eventGroup({
  source: 'Settings API',
  events: {
    enterpriseSaved: type<EntityDataSuccess<EnterpriseSettings>>(),
    accountingSaved: type<EntityDataSuccess<AccountingSettings>>(),
    negativeSaved: type<EntityDataSuccess<NegativeStockValue>>(),
    numberingSaved: type<EntityDataSuccess<DocumentNumbering>>(),
  },
});

const EnterpriseStore = signalStore(
  withRequestData<EnterpriseSettings, void, Partial<EnterpriseEditableFields>>({
    adapter: () => {
      const api = inject(SettingsApiService);

      return { load: () => api.getEnterprise(), save: values => api.saveEnterprise(values) };
    },
    concurrency: 'exhaust',
    error: 'Could not load enterprise settings.',
    saveError: 'Could not save enterprise settings.',
    errorMessage: apiError,
    events: { saved: events.enterpriseSaved },
  }),
);
const AccountingStore = signalStore(
  withRequestData<AccountingSettings, void, Partial<AccountingFields>>({
    adapter: () => {
      const api = inject(SettingsApiService);

      return { load: () => api.getAccounting(), save: values => api.saveAccounting(values) };
    },
    concurrency: 'exhaust',
    error: 'Could not load accounting settings.',
    saveError: 'Could not save accounting settings.',
    errorMessage: apiError,
    events: { saved: events.accountingSaved },
  }),
);
const NegativeStore = signalStore(
  withEntityData<NegativeStockValue, never, void, boolean>({
    adapter: () => {
      const api = inject(SettingsApiService);

      return {
        load: () => api.getNegativeStockValues().pipe(map(entities => ({ entities }))),
        update: (_id, value) => api.saveNegativeStock(value),
      };
    },
    errorMessage: apiError,
    errors: {
      load: 'Could not load negative-stock settings.',
      create: 'Could not save negative-stock settings.',
      update: 'Could not save negative-stock settings.',
      remove: 'Could not remove negative-stock settings.',
    },
    events: { updated: events.negativeSaved },
  }),
);
const NumberingStore = signalStore(
  withEntityData<DocumentNumbering, never, void, { documentType: string; changes: Partial<NumberingFields> }>({
    adapter: () => {
      const api = inject(SettingsApiService);

      return {
        load: () => api.getNumbering().pipe(map(entities => ({ entities }))),
        update: (_id, { documentType, changes }) => api.saveNumbering(documentType, changes),
      };
    },
    errorMessage: apiError,
    errors: {
      load: 'Could not load document numbering.',
      create: 'Could not save document numbering.',
      update: 'Could not save document numbering.',
      remove: 'Could not remove document numbering.',
    },
    events: { updated: events.numberingSaved },
  }),
);

/** Each resource owns its request state; this coordinator enforces cross-section dependencies. */
export const SettingsStore = signalStore(
  withState({ validationError: null as string | null, validationSection: null as 'accounting' | 'negative' | null }),
  withProps(() => ({
    enterprise: new EnterpriseStore(),
    accounting: new AccountingStore(),
    negative: new NegativeStore(),
    numbering: new NumberingStore(),
  })),
  withComputed(store => ({
    enterpriseState: computed(() => ({
      ...store.enterprise.requestState(),
      pending: store.enterprise.loading() || store.enterprise.saving(),
    })),
    accountingState: computed(() => ({
      ...store.accounting.requestState(),
      pending: store.accounting.loading() || store.accounting.saving(),
    })),
    negativeState: computed(() => ({
      ...store.negative.entityState(),
      pending: store.negative.loading() || store.negative.saving(),
      empty: false,
    })),
    numberingState: computed(() => ({
      ...store.numbering.entityState(),
      pending: store.numbering.loading() || store.numbering.saving(),
    })),
    globalNegative: computed(() =>
      store.negative.entities().find(value => value.scope_type === 'GLOBAL' && value.scope_id === null),
    ),
    scopedNegative: computed(() =>
      store.negative.entities().some(value => value.scope_type !== 'GLOBAL' && value.value),
    ),
    negativeStockEnabled: computed(() => store.negative.entities().some(value => value.value)),
  })),
  withMethods(store => ({
    dismissValidation(): void {
      patchState(store, { validationError: null, validationSection: null });
    },
    rejectAccounting(message: string): void {
      patchState(store, { validationError: message, validationSection: 'accounting' });
    },
    saveEnterprise(values: EnterpriseEditableFields) {
      return defer(() => {
        const current = store.enterprise.data();
        if (!current || store.enterprise.loading() || store.enterprise.saving()) {
          return EMPTY;
        }

        const changes = changedFields(values, current);

        return Object.keys(changes).length ? store.enterprise.save(changes) : EMPTY;
      });
    },
    saveAccounting(values: AccountingFields) {
      return defer(() => {
        const current = store.accounting.data();
        if (!current || store.accounting.loading() || store.accounting.saving()) {
          return EMPTY;
        }

        if (
          values.cost_accounting_enabled &&
          !current.cost_accounting_enabled &&
          (!store.negative.loaded() ||
            store.negative.loading() ||
            store.negative.saving() ||
            store.negative.error() ||
            store.negativeStockEnabled())
        ) {
          patchState(store, {
            validationError:
              'Before enabling cost accounting, load negative-stock settings, disable and save the global negative-stock allowance and clear any enabled scoped overrides.',
            validationSection: 'accounting',
          });

          return EMPTY;
        }

        const changes = changedFields(values, current);
        if (!Object.keys(changes).length) {
          return EMPTY;
        }

        patchState(store, { validationError: null, validationSection: null });

        return store.accounting.save(changes);
      });
    },
    saveNegative(value: boolean) {
      return defer(() => {
        if (!store.negative.loaded() || store.negative.loading() || store.negative.saving()) {
          return EMPTY;
        }

        if (
          !store.accounting.loaded() ||
          store.accounting.loading() ||
          store.accounting.error() ||
          store.accounting.saving() ||
          store.accounting.data()?.cost_accounting_enabled
        ) {
          patchState(store, {
            validationError:
              'Negative stock is unavailable until accounting settings are loaded and cost accounting is disabled and saved.',
            validationSection: 'negative',
          });

          return EMPTY;
        }

        const current = store.globalNegative();

        return value !== (current?.value ?? false)
          ? store.negative.update({ id: current?.id ?? 'GLOBAL', payload: value })
          : EMPTY;
      });
    },
    saveNumbering(record: DocumentNumbering, values: NumberingFields) {
      return defer(() => {
        if (!store.numbering.loaded() || store.numbering.loading() || store.numbering.saving()) {
          return EMPTY;
        }

        const current = store.numbering.entityById(record.id);
        if (!current) {
          return EMPTY;
        }

        const changes = changedFields(values, current);

        return Object.keys(changes).length
          ? store.numbering.update({ id: record.id, payload: { documentType: current.document_type, changes } })
          : EMPTY;
      });
    },
  })),
  withEventHandlers(store => {
    const stream = inject(Events);
    const snackBar = inject(MatSnackBar);

    return {
      saved: stream
        .on(events.enterpriseSaved, events.accountingSaved, events.negativeSaved, events.numberingSaved)
        .pipe(
          filter(
            ({ payload }) =>
              store.enterprise.saveCorrelationId() === payload.correlationId ||
              store.accounting.saveCorrelationId() === payload.correlationId ||
              store.negative.ownsRequest(payload.correlationId) ||
              store.numbering.ownsRequest(payload.correlationId),
          ),
          tap(() => snackBar.open('Settings saved.', 'Dismiss', { duration: 4000 })),
        ),
    };
  }),
);
