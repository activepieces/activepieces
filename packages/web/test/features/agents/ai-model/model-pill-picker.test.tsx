/**
 * @vitest-environment jsdom
 */
/* eslint-disable no-var, testing-library/no-unnecessary-act */
import { Check } from 'lucide-react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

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

function renderPicker(onPick: (value: string) => void) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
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
    );
  });
  act(() => {
    document
      .querySelector<HTMLElement>('[data-testid="model-picker-trigger"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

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
});
