# Document feature implementation

Read the root AGENTS.md and the backend document specification before changing behavior.
Keep UI text, comments and documentation in English. Use Material and Tailwind; if an additional
style is needed, make it an application-wide convention, not component-specific CSS.

## Architecture

- `data-access/features/withDocumentData(config)` is the shared document-specific NgRx Signal
  Store feature, composed with `withRequestData`. It owns the saved snapshot, editable draft,
  stable line IDs, local add/update/remove operations and atomic save lifecycle. Supply typed
  load/save callbacks and `toDraft` / `toSave` conversions in each store. Encapsulate the
  request store privately; expose only document-aware retrieve/save/reset operations. Do not substitute an
  HTTP service named "adapter" for this state feature or copy its state into containers.
- Keep document HTTP transport stateless in `DocumentsApiService`. Reuse public master-data
  stores for references: ProductsStore, UnitsStore, WarehousesStore and AdjustmentReasonsStore.
  Their existing API services own their endpoints; do not duplicate those requests in documents
  or add a forkJoin reference loader / separate aggregate reference store.
- Reuse DocumentEditorStore with `withDocumentData`, DocumentListStore with `withRequestData`,
  and catalog stores with `withEntityData`. Pass their `entities()` to presentation components,
  compose reference state through `combineUIStates`, and use existing `loadAll()` only for
  small warehouse/unit/reason dictionaries. ProductsStore.searchProducts returns at most 25
  candidates; retainProducts resolves saved selections by UUID and bounds the reference cache
  to those candidates plus selected records. Never load all product pages for a document. Retry only failed/unloaded stores, without resetting successful dependencies.
  Keep store instances screen-scoped to isolate dictionary pagination from editor options.
  Supply `MASTER_DATA_API_CONFIG` with the document API URL; no directory route guard is needed
  by data-access clients. Loading, errors and cancellation belong in stores, not component flags.
  Neither containers nor presentation components perform HTTP or construct document URLs.
- Forms own transient UI input. Stage one complete draft in the store before an atomic save;
  do not mirror every form event or write row changes to both the form and the store. Fill
  FormArrays in one batch without intermediate events. Draft operations remain available to
  consumers editing the store aggregate directly.
- Containers own route/permission integration, form orchestration and calls to stores.
  Components own filters, list tables, header fields and line entry using typed inputs/outputs.
  Components may manage form interactions but must not fetch data or own backend request state.
- `UIStateContainerComponent` consumes store state and renders loading, Retry, empty and action
  error states. It is presentation, not a replacement for a store. Use its defaults unless a
  specific UX needs a custom template, such as retaining table headers for an empty list.

## Document invariants

- A document is one aggregate: header plus all lines. List queries request only headers;
  GET by UUID loads all lines; Save sends the whole editable aggregate in one request.
- Preserve document and row UUIDs across edits and retries. Removing a row changes the next
  aggregate save, not the database through an independent line endpoint. Retry creation with
  identical data and IDs; reusing an existing UUID with different content is a conflict.
- Author, status, auto_number, number, audit dates and calculated amount are server-owned.
  Preserve exact decimal strings; normalize comma separators without floating point rounding.
- Save edits DRAFT only. POSTED is read-only. Post and Unpost are separate explicit operations;
  never emulate them by changing status or assume endpoints that do not exist. Extend the common
  feature when real backend posting contracts exist, preserving atomicity and idempotency.
- Enforce common typed validation while keeping per-type differences explicit: receipt lines
  have price/amount, write-offs require a reason and have no price. Current stock-unit, duplicate
  product, active reference, warehouse and expiry rules remain authoritative on the backend.
- Failed saves retain entered data. Reference failures must not hide a readable document.
  Dirty navigation asks for confirmation, and route changes must cancel stale loads.

## Validation

Add meaningful adapter/store and UI interaction tests using mocked HTTP. Cover independent
store instances, cancellation, read retries, failed saves, stable UUIDs and type-specific payloads.
Run relevant Nx tests/builds and `npm run check`; never use the application database for UI tests.
