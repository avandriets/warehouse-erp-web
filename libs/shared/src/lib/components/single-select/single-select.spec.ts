import { Component, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { By } from '@angular/platform-browser';

import type { ReferenceOption } from '../../types';
import { SingleSelect } from './single-select';

const item: ReferenceOption = { id: 'uuid-1', code: 'KG', name: 'Kilogram', active: true };

@Component({
  imports: [ReactiveFormsModule, SingleSelect],
  template: `<form #formDirective="ngForm" [formGroup]="form">
    <ui-single-select
      formControlName="unit"
      label="Unit"
      bindValue="id"
      bindLabel="name"
      [required]="required()"
      [items]="items()"
      [allowArchived]="allowArchived()"
      [showError]="form.controls.unit.invalid && (form.controls.unit.touched || formDirective.submitted)"
    />
    <button type="submit">Save</button>
  </form>`,
})
class SelectForm {
  readonly required = signal(true);
  readonly items = signal<ReferenceOption[]>([item]);
  readonly allowArchived = signal(false);
  readonly form = new FormGroup({ unit: new FormControl<string | null>(null, Validators.required) });
}

async function setup(): Promise<{
  fixture: ComponentFixture<SelectForm>;
  host: SelectForm;
  select: SingleSelect;
  input: HTMLInputElement;
}> {
  const fixture = TestBed.createComponent(SelectForm);
  fixture.detectChanges();
  await fixture.whenStable();
  const select = fixture.debugElement.query(By.directive(SingleSelect)).componentInstance as SingleSelect;
  const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

  return { fixture, host: fixture.componentInstance, select, input };
}

describe('SingleSelect forms integration', () => {
  it('shows the label for a UUID and never emits a model write back to the form', async () => {
    const { fixture, host, input } = await setup();
    const changes = vi.fn();
    host.form.controls.unit.valueChanges.subscribe(changes);
    host.form.controls.unit.setValue(item.id);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('Kilogram');
    expect(host.form.controls.unit.valid).toBe(true);
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('searches locally, chooses by keyboard, and stores the UUID', async () => {
    const { fixture, host, input } = await setup();
    input.focus();
    input.value = 'kg';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40 }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.form.controls.unit.value).toBe(item.id);
    expect(host.form.controls.unit.valid).toBe(true);
    await fixture.whenStable();
    expect(input.value).toBe('Kilogram');
  });

  it('invalidates unselected text, including in an optional field, and clears the UUID', async () => {
    const { fixture, host, input } = await setup();
    host.required.set(false);
    host.form.controls.unit.removeValidators(Validators.required);
    fixture.detectChanges();
    host.form.controls.unit.setValue(item.id);
    input.value = 'unlisted';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(host.form.controls.unit.value).toBeNull();
    expect(host.form.controls.unit.hasError('referenceSelection')).toBe(true);
    input.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(host.form.controls.unit.invalid).toBe(true);
  });

  it('shows required errors after markAllAsTouched and removes them after reset', async () => {
    const { fixture, host, input } = await setup();
    expect(input.required).toBe(true);
    expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();
    host.form.markAllAsTouched();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-error')).not.toBeNull();
    host.form.reset();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();
  });

  it('shows errors on form submit and marks the field touched on blur', async () => {
    const { fixture, host, input } = await setup();
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-error')).not.toBeNull();
    input.dispatchEvent(new FocusEvent('blur'));
    expect(host.form.controls.unit.touched).toBe(true);
  });

  it('clears the value and reflects the parent disabled state', async () => {
    const { fixture, host, input } = await setup();
    host.form.controls.unit.setValue(item.id);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('button[aria-label="Clear selection"]') as HTMLButtonElement).click();
    expect(host.form.controls.unit.value).toBeNull();
    expect(host.form.controls.unit.touched).toBe(true);
    host.form.controls.unit.setValue(item.id);
    host.form.disable();
    fixture.detectChanges();
    expect(input.disabled).toBe(true);
    await fixture.whenStable();
    expect(input.value).toBe('Kilogram');
    expect(fixture.nativeElement.querySelector('button[aria-label="Clear selection"]')).toBeNull();
    host.form.enable();
    fixture.detectChanges();
    expect(input.disabled).toBe(false);
  });

  it('resolves a saved UUID when options arrive and revalidates when they change', async () => {
    const { fixture, host, input } = await setup();
    host.items.set([]);
    host.form.controls.unit.setValue(item.id);
    fixture.detectChanges();
    expect(host.form.controls.unit.invalid).toBe(true);
    host.items.set([item]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('Kilogram');
    expect(host.form.controls.unit.valid).toBe(true);
    host.items.set([]);
    fixture.detectChanges();
    expect(host.form.controls.unit.hasError('referenceSelection')).toBe(true);
  });

  it('displays an archived saved value without offering it as a new selection', async () => {
    const { fixture, host, select, input } = await setup();
    host.items.set([{ ...item, active: false }]);
    host.allowArchived.set(true);
    host.form.controls.unit.setValue(item.id);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('Kilogram');
    expect(host.form.controls.unit.valid).toBe(true);
    expect(select.options()).toEqual([]);
    host.allowArchived.set(false);
    fixture.detectChanges();
    expect(host.form.controls.unit.invalid).toBe(true);
  });

  it('binds the configured scalar and label fields', async () => {
    const fixture = TestBed.createComponent(SingleSelect);
    fixture.componentRef.setInput('label', 'Unit');
    fixture.componentRef.setInput('items', [item]);
    fixture.componentRef.setInput('bindValue', 'code');
    fixture.componentRef.setInput('bindLabel', 'code');
    fixture.componentInstance.writeValue('KG');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('input').value).toBe('KG');
    const change = vi.fn();
    fixture.componentInstance.registerOnChange(change);
    fixture.componentInstance.select(item);
    expect(change).toHaveBeenCalledWith('KG');
  });
});
