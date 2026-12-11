import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { toast } from 'sonner';

import { api } from '@/lib/api';

import { assistantHighlight } from './assistant-highlight';

function bind({
  navigate: nextNavigate,
  refreshData,
}: {
  navigate: Navigate;
  refreshData: RefreshData;
}): () => void {
  navigate = nextNavigate;
  refreshAll = refreshData;
  return () => {
    if (navigate === nextNavigate) navigate = null;
    if (refreshAll === refreshData) refreshAll = null;
  };
}

function registerSettingOpener(opener: SettingOpener): () => void {
  settingOpener = opener;
  return () => {
    if (settingOpener === opener) settingOpener = null;
  };
}

function registerDialog({
  dialog,
  open,
}: {
  dialog: string;
  open: (prefill: Record<string, unknown>) => void;
}): () => void {
  dialogs.set(dialog, open);
  return () => {
    if (dialogs.get(dialog) === open) dialogs.delete(dialog);
  };
}

function run({
  toolName,
  input,
}: {
  toolName: string;
  input: Record<string, unknown>;
}): void {
  switch (toolName) {
    case CLIENT_TOOLS.navigate:
      goTo({
        path: text(input.path),
        message: t('Assistant opened {label}', { label: text(input.label) }),
      });
      return;
    case CLIENT_TOOLS.setFilter:
      setFilter({
        path: text(input.path),
        params: paramsOf(input.params),
        label: text(input.label),
      });
      return;
    case CLIENT_TOOLS.highlight:
      assistantHighlight.show(highlightOf(input));
      return;
    case CLIENT_TOOLS.openSetting:
      openSetting(input);
      return;
    case CLIENT_TOOLS.openDialog: {
      const open = dialogs.get(text(input.dialog));
      if (open) {
        open(isRecord(input.prefill) ? input.prefill : {});
        return;
      }
      if (text(input.path)) {
        goTo({
          path: text(input.path),
          message: t('Assistant opened {label}', {
            label: text(input.label),
          }),
        });
      }
      return;
    }
    default:
      return;
  }
}

function goTo({ path, message }: { path: string; message: string }): void {
  if (!navigate || !path) return;
  const back = currentPath();
  if (back === path) return;
  navigate(path);
  toast(message, {
    id: NAV_TOAST_ID,
    action: { label: t('Back'), onClick: () => navigate?.(back) },
  });
}

function setFilter({
  path,
  params,
  label,
}: {
  path: string;
  params: Record<string, string[]>;
  label: string;
}): void {
  if (!navigate || !path) return;
  const back = currentPath();
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, values]) =>
    values.forEach((value) => search.append(key, value)),
  );
  const query = search.toString();
  navigate(query ? `${path}?${query}` : path);
  toast(t('Assistant filtered {label}', { label }), {
    id: NAV_TOAST_ID,
    action: { label: t('Back'), onClick: () => navigate?.(back) },
    cancel: { label: t('Clear'), onClick: () => navigate?.(path) },
  });
}

function openSetting(input: Record<string, unknown>): void {
  const id = text(input.id);
  const highlight = highlightOf(input);
  if (settingOpener && id && settingOpener(id)) {
    assistantHighlight.show(highlight);
    return;
  }
  goTo({
    path: text(input.path),
    message: t('Assistant opened {label}', { label: text(input.label) }),
  });
  assistantHighlight.show(highlight);
}

async function undo(checkpointId: string): Promise<boolean> {
  const restored = await api
    .post<{ restored: boolean }>(
      `/v1/agents/checkpoints/${checkpointId}/restore`,
      {},
    )
    .then(() => true)
    .catch(() => false);
  if (restored) {
    await refresh();
  }
  return restored;
}

async function refresh(): Promise<void> {
  await refreshAll?.().catch(() => undefined);
}

function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

function highlightOf(input: Record<string, unknown>): {
  target?: string;
  text?: string;
  label?: string;
} {
  return {
    ...(text(input.target) ? { target: text(input.target) } : {}),
    ...(text(input.text) ? { text: text(input.text) } : {}),
    ...(text(input.marker) ? { label: text(input.marker) } : {}),
  };
}

function paramsOf(value: unknown): Record<string, string[]> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([key, raw]) => [
      key,
      Array.isArray(raw) ? raw.map(String) : isNil(raw) ? [] : [String(raw)],
    ]),
  );
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isClientTool(name: string): boolean {
  return CLIENT_TOOL_NAMES.has(name);
}

let navigate: Navigate | null = null;
let refreshAll: RefreshData | null = null;
let settingOpener: SettingOpener | null = null;
const dialogs = new Map<string, (prefill: Record<string, unknown>) => void>();

const NAV_TOAST_ID = 'assistant-nav';

const CLIENT_TOOLS = {
  navigate: 'ap_ui_navigate',
  setFilter: 'ap_ui_set_filter',
  highlight: 'ap_ui_highlight',
  openSetting: 'ap_ui_open_setting',
  openDialog: 'ap_ui_open_dialog',
} as const;

const CLIENT_TOOL_NAMES = new Set<string>(Object.values(CLIENT_TOOLS));

export const assistantClientActions = {
  bind,
  registerSettingOpener,
  registerDialog,
  run,
  undo,
  refresh,
  isClientTool,
  CLIENT_TOOLS,
};

type Navigate = (to: string) => void;
type RefreshData = () => Promise<void>;
type SettingOpener = (id: string) => boolean;
