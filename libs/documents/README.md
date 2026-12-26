# Documents

Warehouse document screens for stock capitalization (`stock-receipts`) and stock write-offs
(`stock-write-offs`). This buildable Angular library is lazy-loaded by the ERP shell.

## Structure

- `src/lib/containers`: route, permission and form orchestration for lists/editors.
- `src/lib/components`: filters, table, header fields and line editor; typed inputs/outputs only.
- `src/lib/data-access/features`: reusable `withDocumentData` Signal Store feature.
- `src/lib/data-access/stores`: document editor and header list stores.
- `src/lib/data-access/services`: stateless HTTP transport for documents.
- `src/lib/types`: backend wire contracts and injected configuration types.
- `src/lib/util`: exact decimal arithmetic, form validation and date conversion.
- `src/lib/config`: `DOCUMENTS_CONFIG`, supplied by the host application.

The host mounts `DOCUMENT_ROUTES` beneath a componentless route carrying `data.kind` and
provides `DOCUMENTS_CONFIG` with `apiUrl` and `hasPermission`. The host also supplies HTTP,
authentication, Material theme and an `inventory.read` route guard.

## Document state feature

`withDocumentData<TDocument, TParams, TDraft, TSave, TTarget>(config)` returns a
`SignalStoreFeature`, following the shared `withRequestData` composition pattern.
`DocumentEditorStore` supplies load/save callbacks through `DocumentsApiService`, converts
server responses with `toDraft`, and builds requests with `toSave`. Future document schemas
can supply their own typed headers/rows without inheriting warehouse or price fields.

The feature encapsulates a private request store that reuses cancellation, progress, errors and
events from `withRequestData`. Generic `load`, `save`, `setData` and `setError` mutations are not
exposed on the document store. Public `reset` cancels a read and clears both snapshot and draft;
pending saves prevent resetting or switching documents.
It adds a saved `data` snapshot, editable `draft`, `editable`/UI `state` signals, and methods
`initializeDraft`, `retrieve`, `setDraft`, `addLine`, `updateLine`, `removeLine`, `saveDraft`.
Row operations change only the draft, preserve UUIDs, reject duplicate UUIDs and renumber rows.
Save sends the complete draft; success replaces both snapshots, failure retains edits.
A new read cancels the previous document read. Pending saves block edits and document changes;
POSTED documents are read-only. Posting/unposting will extend this feature when supported by
actual backend contracts.

Form controls own transient UI input. The editor stages one complete draft before saving;
it does not subscribe to every form event or mirror row operations into both form and store.
Loaded rows are filled in a single FormArray batch without intermediate events. Local store row
methods remain available to consumers editing the store draft directly. Containers coordinate
forms/routes, and presentation components receive inputs and emit intent.
Lists use DocumentListStore composed with `withRequestData`. References reuse ProductsStore,
UnitsStore, WarehousesStore and AdjustmentReasonsStore from the public `@warehouse/master-data`
API. These are the same store implementations used by directories, scoped to the document screen
so directory pagination cannot overwrite options. Small warehouse/unit/reason dictionaries use
`loadAll()`. Products use server search capped at 25 results, plus saved products resolved by UUID.
ProductsStore retains only the current candidates and selected references. SingleSelect uses
server search with the existing store, preserving UUID values and archived labels. Components receive `entities()`; dependency states are composed
with `combineUIStates`. Retry loads only missing/failed dependencies and retains successful ones.
There is no document-specific reference API service or aggregate reference store. The document
screen supplies `MASTER_DATA_API_CONFIG` using its configured API URL.

## Behavior

Lists use a compact 1152px layout built with Material and Tailwind, without component CSS.
Search and status remain visible; warehouse and date filters expand on demand and are restored
from the URL. Number search is debounced by 300ms; other filter changes apply immediately.
Reset clears every filter and returns to the first page. Table headers remain visible for empty
results through the state container's empty template, with distinct initial/filtered messages.
Pagination is hidden for zero total; an out-of-range page retains pagination for recovery.
Lists request headers only, preserve filters/pagination in the URL, and open the complete
document by UUID. Filters use number substring, warehouse, status and inclusive local calendar
dates converted into UTC boundaries. Date inputs and displayed timestamps use browser local time;
the backend independently checks enterprise-local date locks.

The editor saves the header and all lines together. Document and line UUIDs are generated before
creation and retained across failed writes. PUT preserves existing line UUIDs and sends an explicit
complete line array. The document number, author, status and audit fields are read-only. Posted
documents and users without edit permission get a disabled form. Failed saves retain form values,
and leaving a dirty form asks for confirmation. Backend warehouse scope checks remain authoritative.

Editor breadcrumbs link to Documents and the current list; add/create buttons retain text labels and other actions use accessible icons
with tooltips. The editor is limited to 1152px, with a short date/warehouse header, a status badge and collapsible
comment/audit details. Table column headers label accessible inputs without repeated floating
labels or permanent hints. Errors appear on invalid input; tooltips explain derived values.
Receipts show an exact, unrounded total amount; units display their symbol once.
Quantity and price accept a dot or comma decimal separator and normalize to a dot for API writes.
Quantity and price remain strings; amount is multiplied with BigInt and decimal scaling, without
floating point rounding. Exponent-form API Decimal strings are expanded before editing. Only stock
units are accepted. Duplicate products, inactive references and warehouses with address storage
are rejected; expiry-required products require a batch-tracking warehouse. Reference snapshots
include archived values for historical display and fetch every page rather than truncating at 100.
Reference loading failures preserve readable documents and can be retried independently of edits.

Posting/unposting, inventory movements, alternative units and address-based line entry are future
slices. Saving a draft does not change stock. There is no delete or posting action in this UI.

## Validation

```sh
npx nx test documents
npx nx test warehouse-erp-ui
npm run check
npx nx build documents
npx nx build warehouse-erp-ui
```

Tests use mocked HTTP and do not modify the application database. Editing requires access to
warehouse, catalog and (for write-offs) adjustment-reason reference endpoints, in addition to the
respective document create/edit permission. Readable documents retain UUID fallback labels if a
reference endpoint is unavailable or forbidden.

Lists and editors use the shared `UIStateContainerComponent` for loading, empty results, read
errors with Retry, save progress and action errors. Editor reference loading has its own standard
container so reference failures do not discard or hide a loaded document. No custom loading or
error markup is maintained by the document screens.

Editable fields show a suffix clear button only while populated. Clearing marks the form dirty,
keeps document/line identities and lets required-field validation run. Clearing a Product also
clears its derived stock unit. Read-only/saving forms do not expose clear buttons. List filter
clears apply immediately and reset pagination.

Date-range validation belongs to the filter form rather than the read-error state. Correcting a
range clears validation even when the resulting URL does not change. Number search reuses
QueryParamSearch; navigation and clear actions cancel stale debounces. Route editors use the
shared pendingChangesGuard policy for dirty forms and in-flight writes.
