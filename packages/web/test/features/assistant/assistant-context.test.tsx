/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup -- this vitest setup has no auto cleanup */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  AssistantPageContext,
  assistantContextUtils,
  useAssistantContext,
} from '@/features/assistant/assistant-context';

function Page({ context }: { context: AssistantPageContext | null }) {
  useAssistantContext(context);
  return null;
}

afterEach(() => {
  cleanup();
  assistantContextUtils.takeOutgoing();
});

describe('assistant page context', () => {
  it('shows the last page that registered and drops it on unmount', () => {
    const { rerender, unmount } = render(
      <Page context={{ kind: 'runs', label: 'Runs', filters: { status: 'Failed' } }} />,
    );
    expect(assistantContextUtils.current()?.label).toBe('Runs');
    rerender(<Page context={{ kind: 'run', id: 'r1', label: 'Run of Leads' }} />);
    expect(assistantContextUtils.current()?.id).toBe('r1');
    unmount();
    expect(assistantContextUtils.current()).toBeNull();
  });

  it('hides a dismissed context until the page changes', () => {
    const { rerender } = render(<Page context={{ kind: 'runs', label: 'Runs' }} />);
    assistantContextUtils.dismiss();
    expect(assistantContextUtils.current()).toBeNull();
    rerender(<Page context={{ kind: 'runs', label: 'Runs', filters: { status: 'Failed' } }} />);
    expect(assistantContextUtils.current()?.filters?.status).toBe('Failed');
  });

  it('builds chip parts from label, filters and selection', () => {
    const parts = assistantContextUtils.chipParts({
      kind: 'runs',
      label: 'Runs',
      filters: { status: 'Failed', flow: '' },
      selection: { ids: ['a', 'b'] },
    });
    expect(parts.slice(0, 2)).toEqual(['Runs', 'Failed']);
    expect(parts).toHaveLength(3);
  });

  it('sends the page and mentions once, then clears mentions', () => {
    render(<Page context={{ kind: 'home', label: 'Home' }} />);
    assistantContextUtils.addMention({ kind: 'flow', id: 'f1', label: 'Lead router' });
    const first = assistantContextUtils.takeOutgoing();
    expect(first.page?.kind).toBe('home');
    expect(first.mentions).toHaveLength(1);
    expect(assistantContextUtils.takeOutgoing().mentions).toHaveLength(0);
  });
});

describe('mentions', () => {
  it('encodes picked mentions and parses them back', () => {
    assistantContextUtils.addMention({ kind: 'person', id: 'u1', label: 'Sara Lee' });
    const encoded = assistantContextUtils.encodeMentions('Invite @Sara Lee as editor');
    expect(encoded).toBe('Invite @[Sara Lee](person:u1) as editor');
    expect(assistantContextUtils.parseMentions(encoded)).toEqual([
      { text: 'Invite ' },
      { text: 'Sara Lee', mention: { label: 'Sara Lee', kind: 'person', id: 'u1' } },
      { text: ' as editor' },
    ]);
  });

  it('leaves text without mentions alone', () => {
    expect(assistantContextUtils.parseMentions('plain')).toEqual([{ text: 'plain' }]);
  });
});
