/**
 * @vitest-environment jsdom
 *
 * The formula editor's "See All" docs link is driven entirely by `docsUrl`:
 * embedders who set `embedding.formulasDocsUrl` get their own reference, those
 * who don't get no link at all, and non-embedded users get the Activepieces
 * docs. Without this, an embedded user is silently sent to our docs.
 *
 * This file uses raw `react-dom` + React's `act` rather than
 * @testing-library/react (which is not a dependency of this package), so the
 * testing-library lint rules that assume that library do not apply.
 */
/* eslint-disable testing-library/no-unnecessary-act */
import { ApFunction } from '@activepieces/core-formula';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_FORMULAS_DOCS_URL,
  FunctionSearchPopover,
} from '@/app/builder/piece-properties/text-input-with-mentions/components/function-search-popover';

declare global {
  // Tells React the test wraps updates in act(); see React's act() docs.
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function renderPopover({
  docsUrl,
  query = '',
  onSelect = () => undefined,
}: {
  docsUrl?: string;
  query?: string;
  onSelect?: (fn: ApFunction) => void;
} = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <FunctionSearchPopover
        query={query}
        position={{ top: 0, left: 0 }}
        editorRef={{ current: null }}
        onSelect={onSelect}
        onClose={() => undefined}
        docsUrl={docsUrl}
      />,
    );
  });
}

function renderedDocsLink() {
  return document.body.querySelector<HTMLAnchorElement>('a[target="_blank"]');
}

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

describe('FunctionSearchPopover docs link', () => {
  it('renders no link when docsUrl is unset (embedded, formulasDocsUrl not configured)', () => {
    renderPopover();
    expect(renderedDocsLink()).toBeNull();
  });

  it('points at the embedder-supplied url when docsUrl is set', () => {
    renderPopover({ docsUrl: 'https://acme.test/help/formulas' });
    expect(renderedDocsLink()?.getAttribute('href')).toBe(
      'https://acme.test/help/formulas',
    );
  });

  it('points at the Activepieces docs outside embed', () => {
    renderPopover({ docsUrl: DEFAULT_FORMULAS_DOCS_URL });
    expect(renderedDocsLink()?.getAttribute('href')).toBe(
      'https://www.activepieces.com/docs/flows/using-formulas',
    );
  });
});

describe('FunctionSearchPopover Enter key', () => {
  it.each([
    { query: 'api', inserted: 'nothing' },
    { query: 'items', inserted: 'nothing' },
    { query: 'tr', inserted: 'trim' },
    { query: 'add', inserted: 'add' },
    { query: 'and', inserted: 'and' },
    { query: 'not', inserted: 'not' },
    { query: 'count', inserted: 'count' },
  ])('typing /$query then Enter inserts $inserted', ({ query, inserted }) => {
    const onSelect = vi.fn();
    renderPopover({ query, onSelect });
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      cancelable: true,
    });
    act(() => {
      window.dispatchEvent(enter);
    });
    expect(onSelect.mock.calls[0]?.[0]?.name ?? 'nothing').toBe(inserted);
    expect(enter.defaultPrevented).toBe(inserted !== 'nothing');
  });
});
