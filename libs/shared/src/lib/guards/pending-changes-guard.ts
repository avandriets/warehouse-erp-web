import type { CanDeactivateFn } from '@angular/router';

import type { PendingChanges } from '../types';

export const pendingChangesGuard: CanDeactivateFn<PendingChanges> = component => component.canLeave();

/** Pending writes stay on the page; discarding unsaved edits requires an explicit choice. */
export function confirmUnsavedChanges(dirty: boolean, saving: boolean): boolean {
  return !saving && (!dirty || window.confirm('Discard unsaved changes?'));
}
