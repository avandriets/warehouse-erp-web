# Administrative settings

Lazy feature mounted at `/administration/settings`. The shell requires `settings.manage` for
both the navigation entry and direct route access. The backend separately enforces
`settings.read` on reads and `settings.manage` on writes.

Enterprise details, accounting, the global negative-stock policy, and each document numbering
rule save independently through the existing settings API. PATCH requests contain only changed
fields; clearing nullable fields sends null. Errors preserve form values.
Reloading reads current values and discards unsaved changes. Identifier captions are fixed in
print templates, so the editor exposes only their numbers and omits caption fields from updates.

Cost accounting makes the negative-stock control unavailable. Enabling cost accounting requires
all saved negative-stock overrides to be false; scoped overrides are reported but are outside
this global-policy editor. The Accounting tab exposes an accounting-currency selector with parent-loaded dictionary options filtered locally, including the saved archived currency. It saves `currency_id` through the existing accounting PATCH. Default VAT references are preserved.

`SettingsApiService` owns stateless HTTP transport. Component-scoped `SettingsStore` composes
independent Enterprise and Accounting request stores (`withRequestData`) and Negative stock and
Numbering entity stores (`withEntityData`). It computes changed fields and coordinates explicit
accounting/negative-stock dependencies. There is no aggregate settings adapter or snapshot.
Independent sections can save concurrently; a save disables only its own form. Failures retain
that section's values and do not reset other forms. Each section uses UIStateContainerComponent
for loading, Retry, saving and errors. Retry fetches only its resource; explicit reload actions
warn before discarding unsaved section input.

Currency options come from the existing public CurrenciesStore/CurrenciesApiService in master-data,
scoped to this page and configured with MASTER_DATA_API_CONFIG. Its request state belongs to the
currency field; lookup failures do not prevent Enterprise or other accounting fields from working.
The `scope:master-data` boundary allows both admin and warehouse consumers to reuse the owning
catalog/reference-data implementations without allowing admin imports of other warehouse features.
Backend policy validation, permissions and structural locks remain authoritative.

EnterpriseSettingsSection, AccountingSettingsSection, NegativeStockSettingsSection and
NumberingSettingsSection own their presentation with typed form/state inputs and intent outputs.
Form factories and metadata live in util/types; the route container composes sections and calls
the existing store. Pending writes block route changes; leaving any dirty section requires a
discard choice. Section state includes saving so a repeated click cannot re-enable a pending form.
