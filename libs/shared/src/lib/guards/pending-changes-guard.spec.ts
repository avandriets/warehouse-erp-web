import { confirmUnsavedChanges } from './pending-changes-guard';

describe('unsaved-change policy', () => {
  afterEach(() => vi.restoreAllMocks());
  it('allows pristine pages without a prompt', () => {
    const confirm = vi.spyOn(window, 'confirm');
    expect(confirmUnsavedChanges(false, false)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
  it('honors the discard choice', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(confirmUnsavedChanges(true, false)).toBe(false);
    confirm.mockReturnValue(true);
    expect(confirmUnsavedChanges(true, false)).toBe(true);
  });
  it('blocks navigation during a write without offering to discard it', () => {
    const confirm = vi.spyOn(window, 'confirm');
    expect(confirmUnsavedChanges(true, true)).toBe(false);
    expect(confirmUnsavedChanges(false, true)).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });
});
