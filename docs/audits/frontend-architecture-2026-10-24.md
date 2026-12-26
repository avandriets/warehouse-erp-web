# Frontend architecture audit — 2026-10-24

## Scope and evidence

Repository: `warehouse-erp-web`, including its existing uncommitted document implementation.
The inventory covered 421 TypeScript/HTML files under `apps` and `libs` before temporary probes.
Detailed inspection focused on document lifecycle, shared state features, reference selection,
master-data screens, settings, access management, authentication and profile workflows.
This is a frontend architecture and behavior audit. Backend correctness, production load and
real authenticated browser behavior were not audited.

Findings distinguish reproduced behavior from code-inspection findings and maintainability
concerns. P2 means a normal-priority correctness/performance/design issue; P3 means cleanup.
Five temporary mocked-HTTP probes reproduced four findings. These probes asserted the observed
behavior to establish evidence; they were removed from the normal suite afterward so tests do
not endorse broken behavior. Reproduction steps and observed results are recorded below.
The original audit was read-only. Follow-ups record subsequent implementation changes.

## Current status — 2026-10-25

All nine original findings have been implemented. The original evidence and locations below
are historical; follow-ups describe the current code. This is closure of these findings, not
an assertion that no further issues exist.

| Finding | Status   | Current implementation                                                                                          |
| ------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| F01     | Resolved | Logout and SDK session changes cancel identity/profile requests; old cold reads cannot enter a new session.     |
| F02     | Resolved | Private request store; document-aware public retrieve/save/reset API.                                           |
| F03     | Resolved | One completed-form emission after batch initialization; one aggregate staged before save.                       |
| F04     | Resolved | Form-level date-range validator; validation clears without a URL change or read retry.                          |
| F05     | Resolved | Independent section stores and existing CurrenciesStore/API.                                                    |
| F06     | Resolved | Product search capped at 25 candidates, selected UUID resolution, bounded cache and stale-request cancellation. |
| F07     | Resolved | Shared CanDeactivate policy for catalog, settings, profile and document editors.                                |
| F08     | Resolved | Shared APX-style SingleSelect with OnPush and explicit form inputs.                                             |
| F09     | Resolved | Four settings section components, typed form factories, shared directory query helpers and URL search.          |

## Findings

### F01 — P2: A late identity response restores the user after logout

**Follow-up, 2026-10-25:** logout and SDK authentication/subject changes invalidate the identity cache and cancel pending identity/profile requests. A session version rejects cold observables created in a previous session. Regression tests cover pending reads, profile writes, cold requests and SDK account changes. Original evidence follows.

**Evidence:** reproduced with the real WarehouseAuthService and mocked HTTP.

**Locations:**

- `libs/auth/src/lib/services/warehouse-auth.service.ts:40`
- `libs/auth/src/lib/services/warehouse-auth.service.ts:56`
- `libs/auth/src/lib/services/warehouse-auth.service.ts:87`

Start `ensureCurrentUser()`, leave `/identity/me` pending, call `logout()`, then deliver the
old response. Logout clears identity but does not invalidate the pending request. Its `tap`
sets the old identity again; `can('users.manage')` returned true for a permission in that old
response. This demonstrates a client-cache lifecycle bug, not a backend authorization bypass.

Invalidate/cancel identity requests on session changes and prevent responses from an earlier
session from updating the current identity. Add a regression test with a delayed response.

### F02 — P2: The document feature exposes inconsistent alternate lifecycle methods

**Follow-up, 2026-10-25:** the request store is private. The public API exposes only document-aware reads, saves and reset; reset clears the snapshot and draft together and is blocked during a save. Regression tests cover the public mutation boundary and request cancellation. Original evidence follows.

**Evidence:** two behaviors reproduced through DocumentEditorStore.

**Locations:**

- `libs/documents/src/lib/data-access/features/with-document-data.ts:22`
- `libs/documents/src/lib/types/document-data.ts:43`
- `libs/shared/src/lib/state/with-request-data.ts:219`

The feature adds `retrieve()` / `saveDraft()` but also exposes inherited `load`, `save`,
`setData` and `reset`. Only the document-specific methods synchronize the editable draft.

Observed sequences:

1. Retrieve a 20-line document, then call public `reset()`: `data` becomes null and `loaded`
   becomes false, while `draft` still contains 20 lines and `editing` remains true.
2. Retrieve document A, then call public `load()` for document B with no lines: `data` is B,
   but `draft` still contains A's lines.

Current containers use the document-specific read method, so the second sequence is a public
contract defect, not a demonstrated current UI overwrite. It undermines safe feature reuse.
Define one document lifecycle API that maintains the invariant for every public mutation.
Keep lower-level request mutations internal or make them document-aware, without adding
another wrapper that leaves the unsafe API exposed.

### F03 — P2: Form/store synchronization rebuilds the document quadratically during load

**Follow-up, 2026-10-25:** removed per-event draft mirroring and duplicate row mutations. Form controls own transient input; save stages one aggregate. FormArray filling suppresses intermediate events. A 20-row workflow test verifies one completed-form emission, no intermediate draft staging on load, and exactly one stage before save. An already rendered OnPush table is also checked on reload. Original evidence follows.

**Evidence:** reproduced with DocumentEditor and a 20-line HTTP response.

**Locations:**

- `libs/documents/src/lib/containers/document-editor/document-editor.ts:114`
- `libs/documents/src/lib/containers/document-editor/document-editor.ts:263`
- `libs/documents/src/lib/data-access/features/with-document-data.ts:50`

Each FormArray insertion emits a form change. The subscription serializes every current row;
`setDraft` then clones and renumbers them. Loading 20 lines caused 20 `setDraft` calls with
1 + 2 + ... + 20 = 210 line entries processed in the submitted drafts, before the extra store
cloning. A document with n rows therefore performs O(n²) work in this synchronization path.
A normal field edit also rebuilds all rows. Row operations additionally update both the store
and the form, which triggers another whole-draft synchronization.

Define ownership explicitly: form controls own transient UI input; the document feature owns
the coherent editable aggregate and request lifecycle. Batch initialization without intermediate
form emissions, synchronize once, and give each row operation one update path. Preserve exact
decimals, UUIDs and the user-requested reusable document feature.

### F04 — P2: A corrected document date filter can leave the list stuck in an error state

**Follow-up, 2026-10-25:** date-range validation is owned by the filter form and displayed inline. Applying an invalid range retains current rows and never changes read-error state. A regression test corrects the range to the already-active URL without a new request. Original evidence follows.

**Evidence:** reproduced through RouterTestingHarness.

**Location:** `libs/documents/src/lib/containers/document-list/document-list.ts:140`

Open `/receipts?limit=50&offset=0`, apply a reversed date range, then clear both dates and
apply again. Range validation writes to the store's read error. The corrected filters match
the current URL, so Router ignores navigation and no request clears the error. The message
remains even though the dates are valid. Explicit Retry recovers it, but is unnecessary work
for the user.

Represent filter validation on the filter form, separately from transport errors. Correcting
validation must clear its own error without depending on navigation or a network response.
Add a regression test for correction to the already-active URL.

### F05 — P2: Settings duplicate currency transport and couple unrelated sections

**Follow-up, 2026-10-25:** removed SettingsAdapterService, CurrencyLookupService and the aggregate SettingsSnapshot. Settings resources now have independent request state, retries and writes. Currency lookup reuses CurrenciesStore/API through an explicit cross-application master-data scope boundary. Tests cover currency failures, section-only retries, concurrent unrelated writes and retained input. Original evidence follows.

**Evidence:** code inspection of the concrete endpoints, adapter and state composition.

**Locations:**

- `libs/admin-settings/src/lib/data-access/services/currency-lookup.service.ts:9`
- `libs/admin-settings/src/lib/data-access/services/settings-adapter.service.ts:16`
- `libs/admin-settings/src/lib/containers/admin-settings/admin-settings.html:8`
- `libs/master-data/src/lib/data-access/stores/currencies.store.ts:24`

CurrencyLookupService issues its own requests to `/reference-data/currencies`, which already
belongs to CurrenciesApiService/CurrenciesStore. SettingsSnapshot embeds those options alongside
four independent settings resources. All five loads share one all-or-nothing subscription.
Failure of the currency lookup, for example, prevents even the Enterprise tab from opening
on initial load. Retry refetches every resource, including previously successful sections.

Reuse the owning currency store through an appropriate public data-access boundary. The current
admin/warehouse scope rules need reconciliation before directly importing master-data into
admin-settings; do not bypass dependency lint or copy another HTTP loader. Separate independent
section readiness and failures, and preserve their forms during unrelated retries.

### F06 — P2: Each document loads the entire product catalog and repeats it per row

**Follow-up, 2026-10-25:** document rows use the shared SingleSelect with bounded server search through ProductsStore. The store retains at most 25 current candidates plus selected records resolved by UUID, and prunes old candidates. Duplicate IDs use a Set; warehouse eligibility is computed once for the candidate set. Tests use a catalog total of 100,000, verify request/cache bounds, selected records, native keyboard selection and cancellation of superseded searches. No production latency benchmark is claimed. The page accumulator now collects pages and flattens once. Original evidence follows.

**Evidence:** code inspection; every-page loading was also verified by the existing document
workflow test. No production-scale benchmark was performed.

**Locations:**

- `libs/documents/src/lib/containers/document-editor/document-editor.ts:143`
- `libs/documents/src/lib/components/document-lines-editor/document-lines-editor.html:55`
- `libs/documents/src/lib/components/document-lines-editor/document-lines-editor.ts:57`
- `libs/shared/src/lib/state/load-all-pages.ts:22`

ProductsStore.loadAll loads every product in sequential pages of 100 before saving becomes
available. Each document row renders the full product option set. For each option,
`productDisabled` searches the warehouse collection and scans other lines. Rendering therefore
combines rows × products × line checks; using a store does not remove this cost.
The generic page accumulator additionally copies the accumulated array on every page.

Use server-backed product search with bounded results and resolve products already referenced
by the document by ID. Keep complete local loading for appropriately small dictionaries.
Avoid a blanket unlimited-list API as a substitute for this selection workflow. Preserve
historical/archived labels and server-side warehouse access checks.

### F07 — P2: Unsaved-edit navigation protection is limited to documents

**Follow-up, 2026-10-25:** catalog editor, settings, profile and document routes share pendingChangesGuard/confirmUnsavedChanges. Pending writes prevent navigation; dirty input requires a discard choice. Successful directory saves mark forms pristine before navigating. Tests cover cancellation, retained input and pending requests remaining active. Original evidence follows.

**Evidence:** route and navigation-handler inspection.

**Locations:**

- `libs/master-data/src/lib/feature/categories/categories.routes.ts:17`
- `libs/master-data/src/lib/feature/categories/containers/category-editor/category-editor.ts:156`
- `libs/documents/src/lib/documents.routes.ts:11` (existing protected example)

Only document routes declare canDeactivate. Master-data editors, settings and profile can be
left through normal navigation with dirty forms. For example, entering a category name and
clicking Back navigates directly without checking `form.dirty`. User input is discarded.
There is also no general in-flight-write navigation policy on these routes.

Agree a common dirty-form and pending-write policy and implement it with Angular's standard
CanDeactivate mechanism, adapting the existing document behavior. Successful saves should
mark forms pristine before navigation. Avoid treating a cancelled HTTP subscription as proof
that the backend did not commit a write.

### F08 — P3: Reference controls hide Angular lifecycle work in an ordinary helper

**Follow-up, 2026-10-25:** replaced by the APX/Acquia-style shared `SingleSelect`.
The former base class, lifecycle helper and four reference-specific wrappers were removed.
The component owns its Material field, registers standard CVA/validator providers and receives
parent form state explicitly. Parents supply store snapshots and business-specific option filters.
No `MatFormFieldControl`, hidden `NgControl` discovery or manual validator attachment remains.
Tests cover UUIDs, keyboard selection, invalid text, clear, required/touched/submit/reset,
disabled state and asynchronously supplied options. Original evidence below describes the
version before this replacement.

**Evidence:** code inspection; this is a maintainability finding, not a newly reproduced
validation failure.

**Locations:**

- `libs/shared/src/lib/state/selection-field-state.ts:7`
- `libs/shared/src/lib/state/local-reference-control.ts:11`
- `libs/master-data/src/lib/feature/units/components/unit-select/unit-select.ts:29`

A helper that appears to calculate field state injects an Injector, ChangeDetectorRef and
DestroyRef, schedules afterNextRender, finds another control dynamically and subscribes to its
events. The base class then coordinates UUID state, an object-or-text FormControl, search state,
validation callbacks and effects. Four selector wrappers inherit that integration and repeat
closely related Material templates.

Use direct Angular/Material controls for simple selection. Retain an actual custom control
where search, unit eligibility or archived-reference behavior requires it, with explicit form
integration and lifecycle ownership. MatFormFieldControl is an available standard contract
but entails implementation work; it is not an automatic synchronization switch. Preserve
search and accessibility requirements rather than replacing every autocomplete with a select.
Merely moving the same hidden helper into another directive would not resolve the design issue.

### F09 — P3: List workflows and the settings screen still require substantial manual copying

**Follow-up, 2026-10-25:** settings now compose four focused section components with typed inputs/outputs; form factories and metadata are separate from route orchestration. Directory lists share pure query normalization, pagination parameters and query equality helpers while keeping feature-specific filters explicit. Documents reuse QueryParamSearch, including debounce cancellation and immediate clear/submit. A regression test prevents a cleared pending search from reappearing. Original evidence follows.

**Evidence:** repeated source structures and responsibility inspection.

**Locations:**

- `libs/master-data/src/lib/feature/units/containers/units/units.ts:105`
- `libs/master-data/src/lib/feature/price-types/containers/price-types/price-types.ts:98`
- `libs/documents/src/lib/components/document-filters/document-filters.ts:41`
- `libs/shared/src/lib/components/query-param-search/query-param-search.ts:24`
- `libs/admin-settings/src/lib/containers/admin-settings/admin-settings.ts:57`

Directory list containers repeat URL decoding, status-control synchronization, equality checks,
load subscriptions, page-size normalization and page navigation. Documents add their own debounce
alongside the existing QueryParamSearch implementation, whose navigation-cancellation behavior
is not part of DocumentFilters. This creates multiple implementations to maintain and test.
AdminSettings also owns four section forms, normalization, numbering editor construction and
cross-section orchestration in one 281-line class with a 165-line template.

Reuse established search behavior and extract cohesive URL/pagination behavior where contracts
match. Keep particular filters and rules explicit. Decompose settings into section components
with typed inputs/outputs while stores retain request orchestration. The goal is less repeated
code and fewer state owners; introducing a universal CRUD framework is not required.

## What is already working

- Document and directory HTTP requests normally go through stores and stateless API services.
  The deleted document-specific reference loader has not reappeared.
- UIStateContainer is used throughout the audited workflows; its standard states should remain.
- PageLayout, Material and Tailwind are reused; the source scan found no component styleUrl,
  inline metadata styles or inline style bindings outside tests.
- The scoped dictionary stores intentionally isolate list pagination from editor options.
  Shared implementations are not a shared application-wide cache. Replacing them with one
  global paginated store would introduce a different correctness problem.
- Exact decimal operations and stable document/line UUIDs are deliberate requirements.
- Small pure functions, RxJS operators, a justified CVA and form-local interaction flags are
  not automatically defects. A confirmation-dialog lifecycle can legitimately outlast the
  store's individual HTTP saving flag. Findings above identify concrete consequences instead.

## Remaining work

The original findings are implemented. Preserve the established stores, document aggregate
feature, shared state component and component boundaries when extending the application.
Backend correctness and real authenticated-browser/production-load behavior remain outside
the scope of this frontend audit.

## Original audit verification

- Four temporary document probes passed: stale draft after reset, stale draft after inherited
  load, quadratic initialization, and the corrected-filter/read-error issue.
- One temporary authentication probe passed: delayed identity response after logout.
- Existing document tests also passed during the probes (38 existing tests, 42 including probes).
- Existing application tests also passed during the authentication probe (67 existing tests,
  68 including the probe).
- Temporary probe sources were retained outside the repository in
  `/tmp/warehouse-frontend-audit-document-probes.spec.ts` and
  `/tmp/warehouse-frontend-audit-auth-probes.spec.ts` for this local audit session.
- After removing the probes, `npx nx run-many -t test --output-style=static` passed for all
  seven projects with test targets: shared, access-management, master-data, admin-settings,
  profile, documents and warehouse-erp-ui.
- `npm run check` passed after cleanup (formatting, HTML formatting, lint and type checks).
- `git diff --check` passed. Application code and existing tests were left unchanged by the audit.

## Implementation verification — 2026-10-25

- `npm run check` passed: formatting, HTML formatting, lint and type checks.
- `npx nx run-many -t test build --output-style=static` passed: 418 tests across
  seven test projects and all configured production build targets.
- Regression coverage includes session cancellation and account changes, date-range
  validation, unsaved navigation and pending saves, bounded product search and UUID
  resolution, stale search cancellation, autocomplete selection, clearing a pending
  search, and preventing duplicate settings saves.
- `git diff --check` passed.
- Backend runtime behavior and a real authenticated-browser walkthrough were not
  part of this verification.

## Additional follow-up — directory status actions

The original audit missed an unnecessary `createDirectoryStatusActions` controller. It
injected dependencies, owned a second busy signal and accepted operation callbacks.
It has been removed from all directory lists and editors. Containers now expose explicit
archive/restore methods; stores remain the source of request state and errors. Confirmation
and pending-dialog state come from Material. Successful changes preserve editor drafts and
refresh the current list filter/page. This correction extends the original audit scope.

Verification after this follow-up: `npm run check` and
`npx nx run-many -t test build --output-style=static` passed (427 tests across
seven test projects). Coverage includes a real archive dialog, duplicate confirmation
prevention, pending-write navigation blocking and draft preservation after failure/success.
`git diff --check` passed.
