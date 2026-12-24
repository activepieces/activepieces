import { HttpMethod } from '@activepieces/pieces-common';
import { joggAiClient } from './client';

async function avatars({ apiKey, isCustom }: { apiKey: string; isCustom: boolean }): Promise<DropdownOptions<number>> {
  const loaded = await loadList({
    apiKey,
    path: isCustom ? '/v1/avatars/custom' : '/v1/avatars',
    op: 'list avatars',
    key: 'avatars',
  });
  if (loaded.error !== undefined) {
    return { disabled: true, options: [], placeholder: loaded.error };
  }
  return {
    disabled: false,
    ...listNote({ loaded, noun: 'avatars', emptyText: isCustom ? 'No avatars in your JoggAI account yet' : 'No avatars found' }),
    options: loaded.items.flatMap((avatar) => {
      const value = avatar['avatar_id'];
      const status = isCustom && typeof avatar['status'] === 'number' ? ` (${AVATAR_STATUS[avatar['status']] ?? 'Processing'})` : '';
      return typeof value === 'number' ? [{ label: `${joggAiClient.firstFilledText([avatar['name']]) ?? value}${status}`, value }] : [];
    }),
  };
}

async function templates({ apiKey, isCustom }: { apiKey: string; isCustom: boolean }): Promise<DropdownOptions<number>> {
  const loaded = await loadList({
    apiKey,
    path: isCustom ? '/v1/templates/custom' : '/v1/templates',
    op: 'list templates',
    key: 'templates',
  });
  if (loaded.error !== undefined) {
    return { disabled: true, options: [], placeholder: loaded.error };
  }
  const emptyText = isCustom
    ? 'No templates in your JoggAI account yet. Create one in JoggAI first.'
    : 'No templates found in the JoggAI library';
  return {
    disabled: false,
    ...listNote({ loaded, noun: 'templates', emptyText }),
    options: loaded.items.flatMap((template) => {
      const value = template['id'];
      return typeof value === 'number' ? [{ label: joggAiClient.firstFilledText([template['name']]) ?? String(value), value }] : [];
    }),
  };
}

async function voices({ apiKey }: { apiKey: string }): Promise<DropdownOptions<string>> {
  const [custom, library] = await Promise.all([
    loadList({ apiKey, path: '/v1/voices/custom', op: 'list custom voices', key: 'voices', timeoutMs: VOICE_TIMEOUT_MS }),
    loadLibraryVoices({ apiKey }),
  ]);
  const byId = new Map<string, Record<string, unknown>>();
  for (const voice of [...custom.items, ...library.items]) {
    const id = voice['voice_id'];
    if (typeof id === 'string' && !byId.has(id)) {
      byId.set(id, voice);
    }
  }
  const notes = [
    custom.error,
    library.error,
    library.isPartial || hasMoreItems(custom) ? `Showing ${byId.size} ${byId.size === 1 ? 'voice' : 'voices'}, JoggAI has more` : undefined,
  ].filter((text) => text !== undefined);
  const placeholder = notes.length > 0 ? notes.map((note) => note.replace(/\.$/, '')).join('. ') : byId.size === 0 ? 'No voices found' : undefined;
  return {
    disabled: byId.size === 0 && notes.length > 0,
    ...(placeholder === undefined ? {} : { placeholder }),
    options: [...byId].map(([value, voice]) => {
      const name = joggAiClient.firstFilledText([voice['name']]) ?? value;
      const details = [voice['language'], voice['gender'], voice['age']].filter(
        (part) => typeof part === 'string' && part.length > 0
      );
      return { label: details.length > 0 ? `${name} (${details.join(', ')})` : name, value };
    }),
  };
}

async function loadLibraryVoices({ apiKey }: { apiKey: string }): Promise<LoadedList & { isPartial: boolean }> {
  const loadOnce = (page: number) =>
    loadList({
      apiKey,
      path: '/v1/voices',
      op: 'list voices',
      key: 'voices',
      queryParams: { page: String(page), page_size: String(VOICE_PAGE_SIZE) },
      timeoutMs: VOICE_TIMEOUT_MS,
    });
  const loadPage = async (page: number) => {
    const loaded = await loadOnce(page);
    return loaded.error === undefined ? loaded : loadOnce(page);
  };
  const first = await loadPage(1);
  if (first.error !== undefined || !hasMoreItems(first)) {
    return { ...first, isPartial: false };
  }
  const pageCount = first.total === undefined ? MAX_VOICE_PAGES : Math.ceil(first.total / Math.max(first.items.length, 1));
  const rest = await Promise.all(
    Array.from({ length: Math.max(Math.min(pageCount, MAX_VOICE_PAGES), 2) - 1 }, (_, index) => loadPage(index + 2))
  );
  const items = [first, ...rest].flatMap((page) => page.items);
  const loadedPages = rest.filter((page) => page.error === undefined);
  return {
    ...first,
    items,
    error: rest.find((page) => page.error !== undefined)?.error,
    isPartial: loadedPages.every((page) => hasMoreItems({ ...page, total: first.total, items })),
  };
}

function listNote({ loaded, noun, emptyText }: { loaded: LoadedList; noun: string; emptyText: string }): { placeholder?: string } {
  if (loaded.items.length === 0) {
    return { placeholder: emptyText };
  }
  return hasMoreItems(loaded) ? { placeholder: `Showing ${loaded.items.length} ${noun}, JoggAI has more` } : {};
}

function hasMoreItems({ items, total, saysMore }: LoadedList): boolean {
  return saysMore ?? (total ?? 0) > items.length;
}

async function loadList({
  apiKey,
  path,
  op,
  key,
  queryParams,
  timeoutMs,
}: {
  apiKey: string;
  path: string;
  op: string;
  key: string;
  queryParams?: Record<string, string>;
  timeoutMs?: number;
}): Promise<LoadedList> {
  try {
    const data = await joggAiClient.request({ apiKey, method: HttpMethod.GET, path, op, queryParams, timeoutMs });
    return {
      items: joggAiClient.listOf({ value: data, key }),
      total: typeof data['total'] === 'number' && data['total'] > 0 ? data['total'] : undefined,
      saysMore: typeof data['has_more'] === 'boolean' ? data['has_more'] : undefined,
      error: undefined,
    };
  } catch (error) {
    return { items: [], total: undefined, saysMore: undefined, error: error instanceof Error ? error.message : `JoggAI ${op} failed` };
  }
}

const AVATAR_STATUS: Partial<Record<number, string>> = { 0: 'Processing', 1: 'Ready', 2: 'Failed' };
const VOICE_PAGE_SIZE = 100;
const MAX_VOICE_PAGES = 10;
const VOICE_TIMEOUT_MS = 12000;

export const joggAiDropdowns = { avatars, templates, voices };

type LoadedList = {
  items: Record<string, unknown>[];
  total: number | undefined;
  saysMore: boolean | undefined;
  error: string | undefined;
};

type DropdownOptions<T> = {
  disabled: boolean;
  placeholder?: string;
  options: { label: string; value: T }[];
};
