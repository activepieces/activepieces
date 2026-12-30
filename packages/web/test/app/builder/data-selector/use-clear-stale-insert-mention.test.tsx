// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

const setInsertMentionHandler = vi.fn();
const setFunctionInsertTarget = vi.fn();

vi.mock('@/app/builder/builder-hooks', () => ({
  useBuilderStateContext: (
    selector: (state: {
      setInsertMentionHandler: typeof setInsertMentionHandler;
      setFunctionInsertTarget: typeof setFunctionInsertTarget;
    }) => unknown,
  ) => selector({ setInsertMentionHandler, setFunctionInsertTarget }),
}));

import { useClearStaleInsertMention } from '@/app/builder/data-selector/use-clear-stale-insert-mention';

const registeredHandler = () => undefined;

function Harness() {
  const dataSelectorRef = useRef<HTMLDivElement>(null);
  useClearStaleInsertMention({ dataSelectorRef });
  return (
    <>
      <input
        data-testid="registering-field"
        onFocus={() => setInsertMentionHandler(registeredHandler)}
      />
      <input data-testid="silent-field" />
      <div
        data-testid="formula-editor"
        tabIndex={0}
        className="ProseMirror ap-text-with-mentions"
      />
      <div ref={dataSelectorRef}>
        <button data-testid="insert">Insert</button>
      </div>
    </>
  );
}

function renderHarness() {
  setInsertMentionHandler.mockClear();
  setFunctionInsertTarget.mockClear();
  render(<Harness />);
  return {
    focus: (testId: string) => screen.getByTestId(testId).focus(),
  };
}

describe('useClearStaleInsertMention', () => {
  it('clears the handler when focus moves to a field that registers none', () => {
    const { focus } = renderHarness();
    focus('registering-field');
    focus('silent-field');

    expect(setInsertMentionHandler).toHaveBeenLastCalledWith(null);
  });

  it('clears the function target when focus moves to a field that registers none', () => {
    const { focus } = renderHarness();
    focus('registering-field');
    focus('silent-field');

    expect(setFunctionInsertTarget).toHaveBeenLastCalledWith(null);
  });

  it('keeps the function target while focus moves to another formula editor', () => {
    const { focus } = renderHarness();
    focus('registering-field');
    setFunctionInsertTarget.mockClear();
    focus('formula-editor');

    expect(setFunctionInsertTarget).not.toHaveBeenCalledWith(null);
  });

  it('keeps the handler a field registers on its own focus', () => {
    const { focus } = renderHarness();
    focus('registering-field');

    expect(setInsertMentionHandler.mock.calls).toEqual([
      [null],
      [registeredHandler],
    ]);
  });

  it('keeps the handler when focus moves into the data selector', () => {
    const { focus } = renderHarness();
    focus('registering-field');
    focus('insert');

    expect(setInsertMentionHandler).toHaveBeenLastCalledWith(registeredHandler);
  });
});
