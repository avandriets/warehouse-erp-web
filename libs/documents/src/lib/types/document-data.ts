import type { Signal } from '@angular/core';
import type { RequestDataConfig, RequestDataFeatureResult, RequestDataState, UIStateStatus } from '@warehouse/shared';
import type { Observable } from 'rxjs';

export interface DocumentAggregate {
  header: { id: string; status: string };
  lines: readonly { id: string }[];
}

export interface DocumentDraftLine {
  id: string;
  line_number: number;
}

export interface DocumentDraft {
  header: object;
  lines: DocumentDraftLine[];
}

export interface DocumentDataConfig<
  TDocument extends DocumentAggregate,
  TParams,
  TDraft extends DocumentDraft,
  TSave,
  TTarget,
> extends RequestDataConfig<TDocument, TParams, TSave> {
  toDraft: (document: TDocument) => TDraft;
  toSave: (draft: TDraft, target: TTarget) => TSave;
}

export interface DocumentDataFeatureResult<
  TDocument extends DocumentAggregate,
  TParams,
  TDraft extends DocumentDraft,
  TSave,
  TTarget,
> {
  state: { editing: boolean; draft: TDraft | null };
  props: {
    [K in keyof RequestDataState<TDocument>]: Signal<RequestDataState<TDocument>[K]>;
  } & RequestDataFeatureResult<TDocument, TParams, TSave>['props'] & {
      state: Signal<UIStateStatus<string>>;
      editable: Signal<boolean>;
    };
  methods: {
    reset(): void;
    dismissActionError(): void;
    dismissError(): void;
    setDraft(draft: TDraft): boolean;
    initializeDraft(draft: TDraft): void;
    retrieve(params: TParams): Observable<TDocument>;
    addLine(line: TDraft['lines'][number]): boolean;
    updateLine(id: string, changes: Partial<Omit<TDraft['lines'][number], 'id' | 'line_number'>>): boolean;
    removeLine(id: string): boolean;
    saveDraft(target: TTarget): Observable<TDocument>;
    rejectSave(message: string): void;
  };
}
