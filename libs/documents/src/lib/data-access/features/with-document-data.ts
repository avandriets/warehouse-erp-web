import { computed } from '@angular/core';
import type { EmptyFeatureResult, SignalStoreFeature } from '@ngrx/signals';
import {
  patchState,
  signalStore,
  signalStoreFeature,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { withRequestData } from '@warehouse/shared';
import type { Observable } from 'rxjs';
import { defer, EMPTY, tap } from 'rxjs';

import type { DocumentAggregate, DocumentDataConfig, DocumentDataFeatureResult, DocumentDraft } from '../../types';

/** Aggregate document state: committed snapshot, editable draft, rows and atomic saves. */
export function withDocumentData<
  TDocument extends DocumentAggregate,
  TParams = void,
  TDraft extends DocumentDraft = DocumentDraft,
  TSave = TDraft,
  TTarget = void,
>(
  config: DocumentDataConfig<TDocument, TParams, TDraft, TSave, TTarget>,
): SignalStoreFeature<EmptyFeatureResult, DocumentDataFeatureResult<TDocument, TParams, TDraft, TSave, TTarget>> {
  const RequestStore = signalStore(
    withRequestData(config),
    withMethods(request => ({
      rejectSave(message: string): void {
        patchState(request, { actionError: message });
      },
    })),
  );

  return signalStoreFeature(
    withState({ editing: false, draft: null as TDraft | null }),
    withProps(() => ({ _request: new RequestStore() })),
    withComputed(store => ({
      data: computed<TDocument | null>(() => store._request.data()),
      loaded: store._request.loaded,
      saving: store._request.saving,
      saveCorrelationId: store._request.saveCorrelationId,
      actionError: store._request.actionError,
      error: store._request.error,
      operations: store._request.operations,
      loading: store._request.loading,
      requestState: store._request.requestState,
      state: computed(() => ({
        ...store._request.requestState(),
        resolved: !store.editing() || store._request.loaded(),
        pending: store._request.loading() || store._request.saving(),
      })),
      editable: computed(
        () =>
          !store._request.saving() &&
          !store._request.loading() &&
          !store._request.error() &&
          (!store.editing() || store._request.loaded()) &&
          (!store._request.data() || store._request.data()?.header.status === 'DRAFT'),
      ),
    })),
    withMethods(store => {
      const reset = (): void => {
        if (store.saving()) {
          return;
        }

        store._request.reset();
        patchState(store, { editing: false, draft: null });
      };
      const setDraft = (draft: TDraft): boolean => {
        if (!store.editable()) {
          return false;
        }

        if (new Set(draft.lines.map(line => line.id)).size !== draft.lines.length) {
          store._request.rejectSave('Document line identifiers must be unique.');

          return false;
        }

        patchState(store, {
          draft: {
            ...draft,
            header: { ...draft.header },
            lines: draft.lines.map((line, index) => ({ ...line, line_number: index + 1 })),
          },
        });

        return true;
      };

      return {
        setDraft,
        reset,
        dismissActionError: (): void => store._request.dismissActionError(),
        dismissError: (): void => store._request.dismissError(),
        initializeDraft(draft: TDraft): void {
          if (store._request.saving()) {
            return;
          }

          reset();
          setDraft(draft);
        },
        retrieve(params: TParams): Observable<TDocument> {
          return defer(() => {
            if (store._request.saving()) {
              return EMPTY;
            }

            reset();
            patchState(store, { editing: true, draft: null });

            return store._request
              .load(params)
              .pipe(tap(document => patchState(store, { draft: config.toDraft(document) })));
          });
        },
        addLine(line: TDraft['lines'][number]): boolean {
          const draft = store.draft();

          return !!draft && setDraft({ ...draft, lines: [...draft.lines, line] });
        },
        updateLine(id: string, changes: Partial<Omit<TDraft['lines'][number], 'id' | 'line_number'>>): boolean {
          const draft = store.draft();

          return (
            !!draft &&
            draft.lines.some(line => line.id === id) &&
            setDraft({
              ...draft,
              lines: draft.lines.map(line =>
                line.id === id ? { ...line, ...changes, id: line.id, line_number: line.line_number } : line,
              ),
            })
          );
        },
        removeLine(id: string): boolean {
          const draft = store.draft();

          return (
            !!draft &&
            draft.lines.some(line => line.id === id) &&
            setDraft({ ...draft, lines: draft.lines.filter(line => line.id !== id) })
          );
        },
        saveDraft(target: TTarget): Observable<TDocument> {
          return defer(() => {
            const draft = store.draft();
            if (!draft || !store.editable()) {
              return EMPTY;
            }

            return store._request
              .save(config.toSave(draft, target))
              .pipe(tap(document => patchState(store, { draft: config.toDraft(document) })));
          });
        },
        rejectSave(message: string): void {
          store._request.rejectSave(message);
        },
      };
    }),
  );
}
