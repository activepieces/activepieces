import { isNil, tryCatchSync } from '@activepieces/core-utils';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export function useRememberLastPage() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    if (isSettingsPath(pathname)) {
      return;
    }
    const title = document.title.split(TITLE_SEPARATOR)[0]?.trim() ?? '';
    const page: LastPage = { path: `${pathname}${search}`, title };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(page));
  }, [pathname, search]);
}

function get(): LastPage | null {
  const raw = window.sessionStorage.getItem(STORAGE_KEY);
  if (isNil(raw)) {
    return null;
  }
  const { data } = tryCatchSync((): unknown => JSON.parse(raw));
  return isLastPage(data) ? data : null;
}

function isSettingsPath(pathname: string): boolean {
  return pathname === '/settings' || pathname.startsWith('/settings/');
}

function isLastPage(value: unknown): value is LastPage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    'title' in value &&
    typeof value.path === 'string' &&
    typeof value.title === 'string'
  );
}

const STORAGE_KEY = 'ap-settings-last-page';
const TITLE_SEPARATOR = ' | ';

export const lastPage = { get, isSettingsPath };

export type LastPage = { path: string; title: string };
