/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-unnecessary-act */
import { Check } from 'lucide-react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({
  t: (key: string, params?: { count?: number }) =>
    key.replace('{count}', String(params?.count ?? '')),
}));

import { ModelPillPicker } from '@/features/agents/ai-model/model-pill-picker';

class ResizeObserverStub implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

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

const manyRows = ({ count, selected }: { count: number; selected: number }) =>
  Array.from({ length: count }, (_, index) =>
    row(`model-${index}`, index === selected),
  );

const roots: Root[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

function renderPicker({
  count,
  selected,
}: {
  count: number;
  selected: number;
}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => {
    root.render(
      <ModelPillPicker
        groups={[
          {
            id: 'openrouter',
            heading: 'OpenRouter',
            rows: manyRows({ count, selected }),
          },
        ]}
        current={{ label: 'Model', icon: null, warn: false }}
        isError={false}
        onRetry={() => undefined}
        onPick={() => undefined}
        disabled={false}
      />,
    );
  });
  act(() => {
    triggerEl()?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

const triggerEl = () =>
  document.querySelector<HTMLElement>('[data-testid="model-picker-trigger"]');
const modelRows = () =>
  document.querySelectorAll('[data-row-id^="model-"]').length;
const showAllRow = () =>
  document.querySelector<HTMLElement>('[data-row-id="openrouter:show-all"]');

describe('ModelPillPicker with many models', () => {
  it('shows the first 30 models and a Show all row', () => {
    renderPicker({ count: 1000, selected: 0 });
    expect(modelRows()).toBe(30);
    expect(showAllRow()?.textContent).toBe('Show all 1000');
  });

  it('keeps the current model visible when it is past the cap', () => {
    renderPicker({ count: 1000, selected: 500 });
    expect(modelRows()).toBe(31);
    expect(document.querySelector('[data-row-id="model-500"]')).not.toBeNull();
  });

  it('shows every model after Show all', () => {
    renderPicker({ count: 100, selected: 0 });
    act(() => {
      showAllRow()?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(modelRows()).toBe(100);
    expect(showAllRow()).toBeNull();
  });

  it('does not cap a short list', () => {
    renderPicker({ count: 30, selected: 0 });
    expect(modelRows()).toBe(30);
    expect(showAllRow()).toBeNull();
  });

  it('caps the list again after the picker is closed and reopened', () => {
    renderPicker({ count: 100, selected: 0 });
    act(() => {
      showAllRow()?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(modelRows()).toBe(100);
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    act(() => {
      triggerEl()?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(modelRows()).toBe(30);
  });

  it('scrolls the Show all row into view when it is highlighted', () => {
    renderPicker({ count: 100, selected: 0 });
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function track() {
      scrolled.push(this);
    };
    act(() => {
      document
        .querySelector('[cmdk-root]')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
        );
    });
    expect(showAllRow()?.getAttribute('data-selected')).toBe('true');
    expect(scrolled).toContain(showAllRow());
  });
});
