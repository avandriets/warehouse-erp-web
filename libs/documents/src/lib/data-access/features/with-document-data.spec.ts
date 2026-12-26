import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { signalStore } from '@ngrx/signals';
import type { Observable } from 'rxjs';
import { of, Subject } from 'rxjs';
import { vi } from 'vitest';

import { withDocumentData } from './with-document-data';

interface TestDocument {
  header: { id: string; status: string; comment: string };
  lines: { id: string; line_number: number; quantity: string }[];
}

type TestDraft = Omit<TestDocument, 'header'> & { header: { comment: string }; source: string };

const original: TestDocument = {
  header: { id: 'document-1', status: 'DRAFT', comment: 'Original' },
  lines: [{ id: 'line-1', line_number: 1, quantity: '1' }],
};
const draft = (): TestDraft => ({
  header: { comment: 'Edited' },
  lines: [
    { id: 'line-1', line_number: 1, quantity: '2.5' },
    { id: 'line-2', line_number: 2, quantity: '3' },
  ],
  source: 'manual',
});
const load = vi.fn<(id: string) => Observable<TestDocument>>();
const save = vi.fn<(request: { id: string; payload: TestDraft }) => Observable<TestDocument>>();
const TestDocumentStore = signalStore(
  withDocumentData<TestDocument, string, TestDraft, { id: string; payload: TestDraft }, string>({
    adapter: () => ({ load, save }),
    toDraft: document => ({
      header: { comment: document.header.comment },
      lines: document.lines.map(line => ({ ...line })),
      source: 'server',
    }),
    toSave: (payload, id) => ({ id, payload }),
    error: 'Load failed',
    saveError: 'Save failed',
  }),
);

describe('withDocumentData', () => {
  beforeEach(() => {
    load.mockReset().mockReturnValue(of(original));
    save.mockReset().mockReturnValue(of(original));
    TestBed.configureTestingModule({ providers: [TestDocumentStore] });
  });

  it('exposes one document lifecycle and resets the snapshot and draft together', () => {
    const store = TestBed.inject(TestDocumentStore);
    store.retrieve('document-1').subscribe();
    store.reset();
    expect(store.data()).toBeNull();
    expect(store.draft()).toBeNull();
    expect(store.editing()).toBe(false);
    expect(store.loaded()).toBe(false);
    expect('load' in store).toBe(false);
    expect('save' in store).toBe(false);
    expect('setData' in store).toBe(false);
  });

  it('edits rows locally, preserves UUIDs and normalizes row order without mutating the saved snapshot', () => {
    const store = TestBed.inject(TestDocumentStore);
    store.retrieve('document-1').subscribe();
    const input = draft();
    store.setDraft(input);
    input.header.comment = 'Changed outside the store';
    input.lines[0].quantity = '99';
    expect(store.draft()?.header.comment).toBe('Edited');
    expect(store.draft()?.lines[0].quantity).toBe('2.5');
    expect(store.draft()?.source).toBe('manual');

    store.addLine({ id: 'line-3', line_number: 10, quantity: '4' });
    store.updateLine('line-3', { quantity: '0.000000001' });
    store.removeLine('line-1');
    expect(store.draft()?.lines).toEqual([
      { id: 'line-2', line_number: 1, quantity: '3' },
      { id: 'line-3', line_number: 2, quantity: '0.000000001' },
    ]);
    expect(store.data()).toEqual(original);
    expect(save).not.toHaveBeenCalled();
  });

  it('rejects duplicate UUIDs and keeps the existing draft', () => {
    const store = TestBed.inject(TestDocumentStore);
    store.initializeDraft(draft());
    expect(store.addLine({ id: 'line-1', line_number: 3, quantity: '5' })).toBe(false);
    expect(store.draft()?.lines).toHaveLength(2);
    expect(store.actionError()).toContain('unique');
  });

  it('retains edits and stable IDs after failure and retries the whole aggregate', () => {
    const store = TestBed.inject(TestDocumentStore);
    store.retrieve('document-1').subscribe();
    store.setDraft(draft());
    const failed = new Subject<TestDocument>();
    save
      .mockReturnValueOnce(failed)
      .mockReturnValueOnce(of({ ...original, header: { ...original.header, comment: 'Edited' } }));
    store.saveDraft('document-1').subscribe();
    expect(store.saving()).toBe(true);
    expect(store.state().pending).toBe(true);
    expect(store.updateLine('line-1', { quantity: '8' })).toBe(false);
    store.saveDraft('document-1').subscribe();
    expect(save).toHaveBeenCalledTimes(1);
    failed.error(new Error('Conflict'));
    expect(store.draft()).toEqual(draft());
    expect(store.data()).toEqual(original);
    expect(store.actionError()).toBe('Save failed');
    expect(store.saving()).toBe(false);
    store.saveDraft('document-1').subscribe();
    expect(save.mock.calls[0][0]).toEqual({ id: 'document-1', payload: draft() });
    expect(save.mock.calls[1][0]).toEqual(save.mock.calls[0][0]);
    expect(store.actionError()).toBeNull();
    expect(store.draft()?.source).toBe('server');
  });

  it('starts requests on subscription and saves the current draft at that time', () => {
    const store = TestBed.inject(TestDocumentStore);
    store.initializeDraft(draft());
    const read = store.retrieve('document-1');
    expect(load).not.toHaveBeenCalled();
    expect(store.editing()).toBe(false);
    const write = store.saveDraft('document-1');
    expect(save).not.toHaveBeenCalled();
    store.updateLine('line-1', { quantity: '7' });
    write.subscribe();
    expect(save.mock.calls[0][0].payload.lines[0].quantity).toBe('7');
    read.subscribe();
    expect(load).toHaveBeenCalledWith('document-1');
  });

  it('sends an explicit empty line array when all rows are removed', () => {
    const store = TestBed.inject(TestDocumentStore);
    store.initializeDraft(draft());
    store.removeLine('line-1');
    store.removeLine('line-2');
    store.saveDraft('new-document').subscribe();
    expect(save.mock.calls[0][0].payload.lines).toEqual([]);
  });

  it('cancels the previous document request before loading another ID', () => {
    const store = TestBed.inject(TestDocumentStore);
    const first = new Subject<TestDocument>();
    const second = new Subject<TestDocument>();
    load.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const old = store.retrieve('first').subscribe();
    store.retrieve('second').subscribe();
    expect(old.closed).toBe(true);
    second.next({ ...original, header: { ...original.header, id: 'second' } });
    first.next(original);
    expect(store.data()?.header.id).toBe('second');
    expect(store.draft()?.header.comment).toBe('Original');
  });

  it('blocks edits and save after a failed read until retry succeeds', () => {
    const store = TestBed.inject(TestDocumentStore);
    const failed = new Subject<TestDocument>();
    load.mockReturnValueOnce(failed);
    store.retrieve('document-1').subscribe();
    failed.error(new Error('Offline'));
    expect(store.setDraft(draft())).toBe(false);
    store.saveDraft('document-1').subscribe();
    expect(save).not.toHaveBeenCalled();
    expect(store.error()).toBe('Load failed');
    store.retrieve('document-1').subscribe();
    expect(store.editable()).toBe(true);
  });

  it('makes posted documents read-only', () => {
    const store = TestBed.inject(TestDocumentStore);
    load.mockReturnValueOnce(of({ ...original, header: { ...original.header, status: 'POSTED' } }));
    store.retrieve('document-1').subscribe();
    expect(store.editable()).toBe(false);
    expect(store.setDraft(draft())).toBe(false);
    expect(store.removeLine('line-1')).toBe(false);
    store.saveDraft('document-1').subscribe();
    expect(save).not.toHaveBeenCalled();
  });

  it('does not replace a draft or start another read during a save', () => {
    const store = TestBed.inject(TestDocumentStore);
    store.initializeDraft(draft());
    save.mockReturnValueOnce(new Subject<TestDocument>());
    store.saveDraft('document-1').subscribe();
    store.initializeDraft({ ...draft(), header: { comment: 'Lost' } });
    store.retrieve('other').subscribe();
    store.reset();
    expect(store.saving()).toBe(true);
    expect(store.draft()?.header.comment).toBe('Edited');
    expect(load).not.toHaveBeenCalled();
  });

  it('isolates document state between component injectors', () => {
    const one = createEnvironmentInjector([TestDocumentStore], TestBed.inject(EnvironmentInjector));
    const two = createEnvironmentInjector([TestDocumentStore], TestBed.inject(EnvironmentInjector));
    try {
      one.get(TestDocumentStore).initializeDraft(draft());
      expect(two.get(TestDocumentStore).draft()).toBeNull();
      expect(two.get(TestDocumentStore).data()).toBeNull();
    } finally {
      one.destroy();
      two.destroy();
    }
  });
});
