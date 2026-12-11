import { isNil } from '@activepieces/core-utils';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { settingsCatalog } from './settings-catalog';

export function useOpenSetting() {
  const navigate = useNavigate();
  return (id: string) => {
    const path = pathFor(id);
    if (isNil(path)) {
      return false;
    }
    navigate(path);
    return true;
  };
}

export function useSettingHighlightFromUrl() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get(SETTING_PARAM);
  useEffect(() => {
    if (isNil(requested)) {
      return;
    }
    const stop = highlight(requested);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(SETTING_PARAM);
        return next;
      },
      { replace: true },
    );
    return stop;
  }, [requested, setSearchParams]);
}

function pathFor(id: string): string | null {
  const setting = settingsCatalog.setting(id);
  const pageId = setting?.page ?? id;
  const page = settingsCatalog.pages.find((item) => item.id === pageId);
  if (isNil(page)) {
    return null;
  }
  return `${page.path}?${SETTING_PARAM}=${encodeURIComponent(
    setting?.id ?? page.id,
  )}`;
}

function highlight(id: string): () => void {
  const started = Date.now();
  let cleanup: (() => void) | null = null;
  const timer = window.setInterval(() => {
    const elapsed = Date.now() - started;
    const element = findTarget({ id, allowFallback: elapsed > FALLBACK_MS });
    if (isNil(element) && elapsed < FIND_TIMEOUT_MS) {
      return;
    }
    window.clearInterval(timer);
    if (!isNil(element)) {
      cleanup = mark(element);
    }
  }, FIND_INTERVAL_MS);
  return () => {
    window.clearInterval(timer);
    cleanup?.();
  };
}

function findTarget({
  id,
  allowFallback,
}: {
  id: string;
  allowFallback: boolean;
}): HTMLElement | null {
  const exact = document.querySelector<HTMLElement>(
    `[${TARGET_ATTR}="${CSS.escape(id)}"]`,
  );
  if (!isNil(exact) || !allowFallback) {
    return exact;
  }
  return document.querySelector<HTMLElement>(
    `[data-slot="settings-content"] h1, [data-slot="settings-content"] h2`,
  );
}

function mark(element: HTMLElement): () => void {
  element.scrollIntoView({ block: 'center', behavior: 'smooth' });
  element.classList.add(...HIGHLIGHT_CLASSES);
  element.setAttribute(ACTIVE_ATTR, '');
  const clear = () => {
    element.classList.remove(...HIGHLIGHT_CLASSES);
    element.removeAttribute(ACTIVE_ATTR);
    window.clearTimeout(timeout);
    document.removeEventListener('pointerdown', clear, true);
    document.removeEventListener('keydown', clear, true);
  };
  const timeout = window.setTimeout(clear, HIGHLIGHT_MS);
  window.setTimeout(() => {
    document.addEventListener('pointerdown', clear, true);
    document.addEventListener('keydown', clear, true);
  }, ARM_DELAY_MS);
  return clear;
}

const SETTING_PARAM = 'setting';
const TARGET_ATTR = 'data-setting-id';
const ACTIVE_ATTR = 'data-setting-highlighted';
const FIND_INTERVAL_MS = 100;
const FIND_TIMEOUT_MS = 4000;
const FALLBACK_MS = 1500;
const HIGHLIGHT_MS = 8000;
const ARM_DELAY_MS = 300;
const HIGHLIGHT_CLASSES = [
  'rounded-lg',
  'outline-2',
  'outline-solid',
  'outline-offset-4',
  'outline-accent-9',
  'transition-[outline-color]',
  'duration-(--dur-micro)',
];

export const settingsHighlight = {
  pathFor,
  highlight,
  SETTING_PARAM,
  TARGET_ATTR,
};
