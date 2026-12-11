import { t } from 'i18next';
import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';

import { cn } from '@/lib/utils';

export function AssistantHighlightLayer() {
  const request = useHighlightStore((s) => s.request);
  if (!request) return null;
  return createPortal(
    <HighlightRing key={request.token} request={request} />,
    document.body,
  );
}

function HighlightRing({ request }: { request: HighlightRequest }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    let frame = 0;
    let element: HTMLElement | null = null;
    let scrolled = false;
    const started = performance.now();
    const tick = () => {
      if (!element || !element.isConnected) {
        element = findTarget(request);
      }
      if (element) {
        if (!scrolled) {
          scrolled = true;
          element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        setRect(element.getBoundingClientRect());
      } else if (performance.now() - started > FIND_TIMEOUT_MS) {
        clear();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear();
    };
    const onPointer = () => clear();
    document.addEventListener('keydown', onKey);
    const pointerTimer = setTimeout(
      () => document.addEventListener('pointerdown', onPointer),
      POINTER_GRACE_MS,
    );
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(pointerTimer);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [request]);
  if (!rect || rect.width === 0) return null;
  return (
    <div
      aria-hidden
      data-assistant-highlight=""
      className="pointer-events-none fixed z-50 rounded-lg border-2 border-dashed border-accent-9 motion-safe:animate-in motion-safe:fade-in"
      style={{
        top: rect.top - RING_GAP_PX,
        left: rect.left - RING_GAP_PX,
        width: rect.width + RING_GAP_PX * 2,
        height: rect.height + RING_GAP_PX * 2,
      }}
    >
      <span
        className={cn(
          'absolute -top-3 right-2 flex h-5 items-center gap-1 rounded-md bg-accent-9 px-1.5 text-xs font-medium text-on-accent',
        )}
      >
        <Sparkles className="size-3" />
        {request.label ?? t('Here')}
      </span>
    </div>
  );
}

function findTarget(request: HighlightRequest): HTMLElement | null {
  if (request.target) {
    const byKey = document.querySelector<HTMLElement>(
      `[data-ai-target="${CSS.escape(request.target)}"]`,
    );
    if (byKey && isVisible(byKey)) return byKey;
  }
  if (!request.text) return null;
  const needle = request.text.trim().toLowerCase();
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(TEXT_CANDIDATES),
  ).filter(
    (element) =>
      !element.closest('[data-assistant-panel]') &&
      isVisible(element) &&
      (element.textContent ?? '').toLowerCase().includes(needle),
  );
  const smallest = candidates.sort(
    (a, b) => (a.textContent ?? '').length - (b.textContent ?? '').length,
  )[0];
  if (!smallest) return null;
  return rowOf(smallest);
}

function rowOf(element: HTMLElement): HTMLElement {
  const row = element.closest<HTMLElement>(ROW_SELECTOR);
  if (row && !row.closest('[data-assistant-panel]')) return row;
  const parent = element.parentElement;
  if (
    parent &&
    parent.getBoundingClientRect().width < MAX_ROW_WIDTH_PX &&
    parent.querySelector('button, input, [role="switch"], select')
  ) {
    return parent;
  }
  return element;
}

function isVisible(element: HTMLElement): boolean {
  return element.getClientRects().length > 0;
}

function show(request: Omit<HighlightRequest, 'token'>): void {
  useHighlightStore.setState({ request: { ...request, token: Date.now() } });
}

function clear(): void {
  useHighlightStore.setState({ request: null });
}

const useHighlightStore = create<{ request: HighlightRequest | null }>(
  () => ({ request: null }),
);

const TEXT_CANDIDATES =
  'label, button, a, h1, h2, h3, h4, td, th, dt, li, p, span, [role="row"]';
const ROW_SELECTOR = '[data-ai-target], tr, [role="row"], li';
const RING_GAP_PX = 4;
const MAX_ROW_WIDTH_PX = 900;
const FIND_TIMEOUT_MS = 4000;
const POINTER_GRACE_MS = 400;

export const assistantHighlight = { show, clear };

type HighlightRequest = {
  token: number;
  target?: string;
  text?: string;
  label?: string;
};
