// @vitest-environment jsdom
import { act, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { floatMove } from '@/app/components/chat-panel/use-float-move';
import {
  ChatWidth,
  chatLayoutUtils,
} from '@/features/workspace/lib/chat-layout';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

vi.mock('i18next', () => ({ t: (key: string) => key }));

const bounds = { width: 1000, height: 800 };
const panelBox = { left: 0, top: 0, width: 0, height: 0 };
const cardBox = { left: 0, width: bounds.width };
const observers: ResizeObserverCallback[] = [];
let drag: ReturnType<typeof floatMove.useFloatMove>['drag'] = null;

function Harness({
  chatWidth,
  overlay = false,
}: {
  chatWidth: ChatWidth;
  overlay?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const move = floatMove.useFloatMove({
    panelRef,
    chatWidth,
    canFloat: true,
    overlay,
  });
  drag = move.drag;
  return (
    <div data-testid="card">
      <div
        ref={panelRef}
        id={chatLayoutUtils.PANEL_ID}
        data-testid="panel"
        onPointerDown={move.onPointerDown}
        onPointerMove={move.onPointerMove}
        onPointerUp={move.onPointerUp}
        onLostPointerCapture={move.onLostPointerCapture}
      >
        <div data-chat-header>
          <span data-testid="header" />
        </div>
        <div
          data-testid="corner"
          data-float-resize
          data-x="left"
          data-y="top"
        />
      </div>
    </div>
  );
}

function setup({
  chatWidth,
  panel,
  overlay = false,
}: {
  chatWidth: ChatWidth;
  panel: typeof panelBox;
  overlay?: boolean;
}) {
  Object.assign(panelBox, panel);
  const view = render(<Harness chatWidth={chatWidth} overlay={overlay} />);
  const card = view.getByTestId('card');
  Object.assign(cardBox, { left: 0, width: bounds.width });
  Object.defineProperty(card, 'clientWidth', { get: () => cardBox.width });
  Object.defineProperty(card, 'clientHeight', { value: bounds.height });
  card.getBoundingClientRect = () =>
    new DOMRect(cardBox.left, 0, cardBox.width, bounds.height);
  view.getByTestId('panel').getBoundingClientRect = () =>
    new DOMRect(panelBox.left, panelBox.top, panelBox.width, panelBox.height);
  return view;
}

function pointer({
  pointerId = 1,
  x,
  y,
}: {
  pointerId?: number;
  x: number;
  y: number;
}) {
  return {
    pointerId,
    clientX: x,
    clientY: y,
    button: 0,
    isPrimary: true,
    pointerType: 'mouse',
  };
}

function savedRect() {
  const { floatAnchor, floatSize } = useChatPanel.getState();
  return chatLayoutUtils.floatRectFor({
    anchor: floatAnchor,
    size: floatSize,
    bounds,
  });
}

class TestPointerEvent extends MouseEvent {
  pointerId: number;
  isPrimary: boolean;
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.isPrimary = init.isPrimary ?? true;
    this.pointerType = init.pointerType ?? 'mouse';
  }
}

beforeAll(() => {
  Object.defineProperty(window, 'PointerEvent', {
    value: TestPointerEvent,
    configurable: true,
  });
  Object.defineProperty(window, 'ResizeObserver', {
    value: class {
      constructor(callback: ResizeObserverCallback) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    },
    configurable: true,
  });
});

describe('moving the floating chat', () => {
  beforeEach(() => {
    window.innerWidth = 1440;
    window.innerHeight = 900;
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
      run(0);
      return 0;
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Element.prototype.setPointerCapture = vi.fn();
    Element.prototype.hasPointerCapture = vi.fn(() => true);
    Element.prototype.releasePointerCapture = vi.fn();
    useChatPanel.setState({
      open: true,
      mode: 'left',
      floating: true,
      floatAnchor: { corner: 'top-left', dx: 400, dy: 100 },
      floatSize: { w: 372, h: 600 },
      dockPreview: null,
    });
    observers.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ignores a second pointer while one is dragging', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 500, y: 120 }));
    fireEvent.pointerMove(header, pointer({ x: 450, y: 170 }));
    fireEvent.pointerDown(header, pointer({ pointerId: 2, x: 100, y: 600 }));
    fireEvent.pointerMove(header, pointer({ pointerId: 2, x: 100, y: 700 }));
    fireEvent.pointerUp(header, pointer({ pointerId: 2, x: 100, y: 700 }));
    expect(drag?.rect).toMatchObject({ x: 350, y: 150 });
    fireEvent.pointerUp(header, pointer({ x: 450, y: 170 }));
    expect(savedRect()).toMatchObject({ x: 350, y: 150, w: 372, h: 600 });
  });

  it('starts a resize without a jump from where the handle was grabbed', () => {
    useChatPanel.setState({
      floatAnchor: { corner: 'bottom-right', dx: 228, dy: 100 },
    });
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const corner = view.getByTestId('corner');
    fireEvent.pointerDown(corner, pointer({ x: 403, y: 103 }));
    fireEvent.pointerMove(corner, pointer({ x: 402, y: 102 }));
    expect(drag?.rect).toEqual({ x: 399, y: 99, w: 373, h: 601 });
    fireEvent.pointerUp(corner, pointer({ x: 402, y: 102 }));
    expect(savedRect()).toEqual({ x: 399, y: 99, w: 373, h: 601 });
  });

  it('stops a resize at the minimum size and the page inset, without a jump', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const corner = view.getByTestId('corner');
    fireEvent.pointerDown(corner, pointer({ x: 400, y: 100 }));
    fireEvent.pointerMove(corner, pointer({ x: 900, y: 900 }));
    expect(drag?.rect).toEqual({ x: 432, y: 280, w: 340, h: 420 });
    fireEvent.pointerMove(corner, pointer({ x: -500, y: -500 }));
    expect(drag?.rect).toEqual({ x: 212, y: 16, w: 560, h: 684 });
  });

  it('drops an undocked chat exactly where it was dragged', () => {
    useChatPanel.setState({ floating: false });
    const view = setup({
      chatWidth: 'left',
      panel: { left: 0, top: 0, width: 400, height: 800 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 150, y: 20 }));
    fireEvent.pointerMove(header, pointer({ x: 500, y: 150 }));
    const dragged = drag?.rect;
    expect(dragged).toEqual({ x: 350, y: 130, w: 372, h: 600 });
    fireEvent.pointerUp(header, pointer({ x: 500, y: 150 }));
    expect(useChatPanel.getState().floating).toBe(true);
    expect(savedRect()).toEqual(dragged);
  });

  it('docks on a push against the wall and keeps the saved floating place', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 500, y: 120 }));
    fireEvent.pointerMove(header, pointer({ x: 950, y: 120 }));
    expect(drag?.side).toBe('right');
    fireEvent.pointerUp(header, pointer({ x: 950, y: 120 }));
    expect(useChatPanel.getState()).toMatchObject({
      floating: false,
      mode: 'right',
      floatAnchor: { corner: 'top-left', dx: 400, dy: 100 },
    });
  });

  it('pins the chat to the wall while the page card widens for the dock preview', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 500, y: 120 }));
    fireEvent.pointerMove(header, pointer({ x: 30, y: 120 }));
    expect(useChatPanel.getState().dockPreview).toBe('left');
    Object.assign(cardBox, { left: -192, width: bounds.width + 192 });
    act(() => observers.forEach((run) => run([], {} as ResizeObserver)));
    expect(drag?.rect.x).toBe(chatLayoutUtils.FLOAT_INSET);
    expect(drag?.side).toBe('left');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(drag).toBeNull();
    expect(useChatPanel.getState().dockPreview).toBeNull();
  });

  it('cancels a drag when the page card resizes without a dock preview', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 500, y: 120 }));
    fireEvent.pointerMove(header, pointer({ x: 450, y: 170 }));
    Object.assign(cardBox, { width: bounds.width - 192 });
    act(() => observers.forEach((run) => run([], {} as ResizeObserver)));
    expect(drag).toBeNull();
  });

  it('never previews the right wall when the chat overlays a narrow builder', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
      overlay: true,
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 500, y: 120 }));
    fireEvent.pointerMove(header, pointer({ x: 990, y: 120 }));
    expect(drag?.side).toBeNull();
    fireEvent.pointerMove(header, pointer({ x: 30, y: 120 }));
    expect(drag?.side).toBe('left');
    fireEvent.pointerMove(header, pointer({ x: 990, y: 120 }));
    fireEvent.pointerUp(header, pointer({ x: 990, y: 120 }));
    expect(useChatPanel.getState()).toMatchObject({ floating: true });
    expect(savedRect().x).toBe(bounds.width - 16 - 372);
  });

  it('cleans up the page when the chat unmounts mid-drag', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 500, y: 120 }));
    fireEvent.pointerMove(header, pointer({ x: 450, y: 170 }));
    expect(document.documentElement.dataset.chatDrag).toBe('');
    view.unmount();
    expect(document.documentElement.dataset.chatDrag).toBeUndefined();
    expect(document.documentElement.style.cursor).toBe('');
    const before = useChatPanel.getState();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useChatPanel.getState()).toBe(before);
  });

  it('cancels a drag when the chat closes under it and never reopens it', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 500, y: 120 }));
    fireEvent.pointerMove(header, pointer({ x: 450, y: 170 }));
    act(() => useChatPanel.getState().setOpen(false));
    expect(drag).toBeNull();
    fireEvent.pointerUp(header, pointer({ x: 450, y: 170 }));
    expect(useChatPanel.getState()).toMatchObject({
      open: false,
      floatAnchor: { corner: 'top-left', dx: 400, dy: 100 },
    });
  });

  it('cancels a drag when the window resizes', () => {
    const view = setup({
      chatWidth: 'floating',
      panel: { left: 400, top: 100, width: 372, height: 600 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 500, y: 120 }));
    fireEvent.pointerMove(header, pointer({ x: 450, y: 170 }));
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(drag).toBeNull();
    fireEvent.pointerUp(header, pointer({ x: 450, y: 170 }));
    expect(savedRect()).toMatchObject({ x: 400, y: 100 });
  });

  it('does not dock on the way out of the dock it was pulled from', () => {
    useChatPanel.setState({ floating: false });
    const view = setup({
      chatWidth: 'left',
      panel: { left: 0, top: 0, width: 400, height: 800 },
    });
    const header = view.getByTestId('header');
    fireEvent.pointerDown(header, pointer({ x: 10, y: 20 }));
    fireEvent.pointerMove(header, pointer({ x: 10, y: 60 }));
    expect(drag?.side).toBeNull();
  });
});

describe('moving the chat from the keyboard', () => {
  beforeEach(() => {
    window.innerWidth = 1440;
    window.innerHeight = 900;
    document.body.innerHTML = `<div id="card"><div id="${chatLayoutUtils.PANEL_ID}"></div></div>`;
    const card = document.getElementById('card');
    Object.defineProperty(card, 'clientWidth', { value: bounds.width });
    Object.defineProperty(card, 'clientHeight', { value: bounds.height });
    if (card) card.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
  });

  function press(init: { key: string; altKey?: boolean; shiftKey?: boolean }) {
    floatMove.moveByKey({
      altKey: false,
      shiftKey: false,
      preventDefault: () => undefined,
      ...init,
    });
  }

  it('docks to either side with Alt and the arrow keys', () => {
    useChatPanel.setState({ open: true, mode: 'left', floating: false });
    press({ key: 'ArrowRight', altKey: true });
    expect(useChatPanel.getState()).toMatchObject({
      mode: 'right',
      floating: false,
    });
    useChatPanel.setState({ floating: true });
    press({ key: 'ArrowRight', altKey: true });
    expect(useChatPanel.getState().floating).toBe(false);
  });

  it('only switches sides below 1024px and keeps the floating choice', () => {
    window.innerWidth = 1000;
    useChatPanel.setState({ open: true, mode: 'left', floating: true });
    press({ key: 'ArrowRight', altKey: true });
    expect(useChatPanel.getState()).toMatchObject({
      mode: 'right',
      floating: true,
    });
  });

  it('never docks right from the keyboard when the chat overlays a narrow builder', () => {
    document
      .getElementById(chatLayoutUtils.PANEL_ID)
      ?.setAttribute('data-overlay', 'true');
    useChatPanel.setState({ open: true, mode: 'left', floating: true });
    const docks = useChatPanel.getState().docks;
    press({ key: 'ArrowRight', altKey: true });
    expect(useChatPanel.getState()).toMatchObject({ docks, floating: true });
  });

  it('does nothing when docking to the side the chat is already on', () => {
    useChatPanel.setState({
      open: true,
      mode: 'right',
      floating: false,
      announcement: null,
    });
    const docks = useChatPanel.getState().docks;
    press({ key: 'ArrowRight', altKey: true });
    expect(useChatPanel.getState()).toMatchObject({
      docks,
      announcement: null,
    });
  });

  it('moves a floating chat by 16px, or 64px with Shift', () => {
    useChatPanel.setState({
      open: true,
      floating: true,
      floatAnchor: { corner: 'top-left', dx: 400, dy: 100 },
      floatSize: { w: 372, h: 600 },
    });
    press({ key: 'ArrowLeft' });
    expect(savedRect()).toMatchObject({ x: 384, y: 100 });
    press({ key: 'ArrowDown', shiftKey: true });
    expect(savedRect()).toMatchObject({ x: 384, y: 164 });
  });
});

describe('resize hit zones', () => {
  it('puts every corner after every edge, so a corner wins where they meet', () => {
    const kinds = floatMove.RESIZE_HANDLES.map(({ x, y }) =>
      x && y ? 'corner' : 'edge',
    );
    expect(kinds).toEqual([...Array(4).fill('edge'), ...Array(4).fill('corner')]);
  });

  it.each([
    [{ x: 'left', y: 'top' }, 'bottom-right'],
    [{ x: 'right', y: 'bottom' }, 'top-left'],
    [{ x: null, y: 'top' }, 'bottom-left'],
    [{ x: 'left', y: null }, 'top-right'],
  ] as const)('a %j handle keeps the %s corner still', (handle, corner) => {
    expect(floatMove.keepFor(handle)).toBe(corner);
  });

  it.each([
    [{ x: 'left', y: 'top' }, 'nwse-resize'],
    [{ x: 'right', y: 'top' }, 'nesw-resize'],
    [{ x: 'left', y: null }, 'ew-resize'],
    [{ x: null, y: 'bottom' }, 'ns-resize'],
  ] as const)('a %j handle shows %s', (handle, cursor) => {
    expect(floatMove.handleCursor(handle)).toBe(cursor);
  });
});

