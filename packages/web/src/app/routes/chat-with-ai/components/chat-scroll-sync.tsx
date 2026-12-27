import { MutableRefObject, RefObject, useEffect, useRef } from 'react';
import { useStickToBottomContext } from 'use-stick-to-bottom';

export function MatchScrollGutter({
  footerRef,
}: {
  footerRef: RefObject<HTMLDivElement | null>;
}) {
  const probeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const probe = probeRef.current;
    const footer = footerRef.current;
    if (!probe || !footer) return;
    const measure = () =>
      footer.style.setProperty(
        GUTTER_PROPERTY,
        `${probe.offsetWidth - probe.clientWidth}px`,
      );
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      footer.style.removeProperty(GUTTER_PROPERTY);
    };
  }, [footerRef]);
  return (
    <div
      ref={probeRef}
      aria-hidden
      data-chat-gutter-probe
      className="pointer-events-none invisible absolute h-px w-10 overflow-y-scroll [scrollbar-gutter:stable_both-edges]"
    />
  );
}

export function KeepBottomOnFooterGrowth({
  footerRef,
}: {
  footerRef: RefObject<HTMLDivElement | null>;
}) {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();
  const atBottomRef = useRef(isAtBottom);
  useEffect(() => {
    atBottomRef.current = isAtBottom;
  }, [isAtBottom]);
  useEffect(() => {
    const footer = footerRef.current;
    if (!footer) return;
    let height = footer.offsetHeight;
    const observer = new ResizeObserver(() => {
      const next = footer.offsetHeight;
      if (next > height && atBottomRef.current) {
        Promise.resolve(scrollToBottom('instant')).catch(() => undefined);
      }
      height = next;
    });
    observer.observe(footer);
    return () => observer.disconnect();
  }, [footerRef, scrollToBottom]);
  return null;
}

export function ExposeScrollToBottom({
  scrollToBottomRef,
}: {
  scrollToBottomRef: MutableRefObject<(() => void) | null>;
}) {
  const { scrollToBottom } = useStickToBottomContext();
  useEffect(() => {
    scrollToBottomRef.current = () => {
      Promise.resolve(scrollToBottom('instant')).catch(() => undefined);
    };
    return () => {
      scrollToBottomRef.current = null;
    };
  }, [scrollToBottomRef, scrollToBottom]);
  return null;
}

const GUTTER_PROPERTY = '--chat-scroll-gutter';
