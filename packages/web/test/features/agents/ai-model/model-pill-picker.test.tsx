/**
 * @vitest-environment jsdom
 */
/* eslint-disable no-var, testing-library/no-unnecessary-act */
import { Check } from 'lucide-react';
import { act, ReactNode } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({
  t: (key: string) => key,
}));

import { ModelPillPicker } from '@/features/agents/ai-model/model-pill-picker';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

Element.prototype.scrollIntoView = () => undefined;
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;
if (!globalThis.PointerEvent) {
  globalThis.PointerEvent = MouseEvent as never;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const row = (id: string, selected: boolean) => ({
  id,
  value: id,
  name: id,
  icon: { kind: 'credits' as const, icon: Check },
  isDefault: false,
  selected,
  searchText: id,
  footer: { title: id, facts: '', capabilities: '' },
});

const roots: Root[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  document.body.innerHTML = '';
});

function renderPicker(
  onPick: (value: string) => void,
  wrap: (picker: ReactNode) => ReactNode = (picker) => picker,
) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => {
    root.render(
      wrap(
        <ModelPillPicker
          groups={[
            {
              id: 'g',
              heading: 'G',
              rows: [row('fast', true), row('heavy', false)],
            },
          ]}
          current={{ label: 'Fast', icon: null, warn: false }}
          isError={false}
          onRetry={() => undefined}
          onPick={onPick}
          disabled={false}
        />,
      ),
    );
  });
  act(() => {
    document
      .querySelector<HTMLElement>('[data-testid="model-picker-trigger"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

const press = (key: string) => {
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  });
};

const pickerIsOpen = () =>
  document.querySelector('[data-row-id="heavy"]') !== null;

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

const click = (id: string) => {
  act(() => {
    document
      .querySelector<HTMLElement>(`[data-row-id="${id}"]`)
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
};

describe('ModelPillPicker', () => {
  it('applies a pick on select and ignores re-picking the current model', () => {
    const onPick = vi.fn();
    renderPicker(onPick);

    click('fast');
    expect(onPick).not.toHaveBeenCalled();

    renderPicker(onPick);
    click('heavy');
    expect(onPick).toHaveBeenCalledExactlyOnceWith('heavy');
    expect(pickerIsOpen()).toBe(false);
  });

  it('shows only the highlighted row in the details box and hides the sizers', () => {
    renderPicker(vi.fn());
    const box = document.querySelector('[aria-live="polite"]');
    expect(box?.querySelector('[data-active]')?.textContent).toBe('fast');
    expect(
      Array.from(box?.children ?? []).filter(
        (child) => child.getAttribute('aria-hidden') !== 'true',
      ),
    ).toHaveLength(1);
  });

  it('moves focus into the list so arrows and Enter pick a model', () => {
    const onPick = vi.fn();
    renderPicker(onPick);
    expect(document.activeElement?.closest('[cmdk-list]')).not.toBeNull();

    press('ArrowDown');
    press('Enter');
    expect(onPick).toHaveBeenCalledExactlyOnceWith('heavy');
  });

  it('closes on Escape without changing the model', () => {
    const onPick = vi.fn();
    renderPicker(onPick);
    expect(pickerIsOpen()).toBe(true);
    press('ArrowDown');
    press('Escape');
    expect(onPick).not.toHaveBeenCalled();
    expect(pickerIsOpen()).toBe(false);
  });

  it('returns focus to the composer after a pick but not after Escape', async () => {
    const withComposer = (picker: ReactNode) => (
      <div className="@container/chat">
        {picker}
        <textarea data-testid="composer" />
      </div>
    );
    const composer = () =>
      document.querySelector<HTMLElement>('[data-testid="composer"]');

    renderPicker(vi.fn(), withComposer);
    click('heavy');
    expect(document.activeElement === composer()).toBe(true);
    await settle();
    expect(pickerIsOpen()).toBe(false);
    expect(document.activeElement === composer()).toBe(true);

    act(() => composer()?.blur());
    renderPicker(vi.fn(), withComposer);
    press('Escape');
    await settle();
    expect(pickerIsOpen()).toBe(false);
    expect(document.activeElement === composer()).toBe(false);
  });
});
