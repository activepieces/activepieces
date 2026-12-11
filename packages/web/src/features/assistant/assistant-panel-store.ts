import { isObject } from '@activepieces/core-utils';
import { create } from 'zustand';

import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { safeStorage } from '@/lib/safe-storage';

const STORAGE_KEY = 'assistant-panel';
const MIN_WIDTH = 360;
const MAX_WIDTH = 560;
const DEFAULTS: Saved = { open: false, width: 400, mode: 'ask' };

function clampWidth(width: number): number {
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));
}

function readSaved(): Saved {
  const saved = safeStorage.readJson({ area: 'local', key: STORAGE_KEY });
  const open = useChatPanel.getState().open;
  if (!isObject(saved)) return { ...DEFAULTS, open };
  return {
    open,
    width:
      typeof saved.width === 'number'
        ? clampWidth(saved.width)
        : DEFAULTS.width,
    mode: saved.mode === 'do' ? 'do' : 'ask',
  };
}

function save({ open, width, mode }: Saved): void {
  safeStorage.writeJson({
    area: 'local',
    key: STORAGE_KEY,
    value: { open, width, mode },
  });
}

export const useAssistantPanel = create<AssistantPanelState>((set, get) => {
  const update = (patch: Partial<Saved>) => {
    set(patch);
    save(get());
  };
  return {
    ...readSaved(),
    setOpen: (open) => {
      if (open !== get().open) update({ open });
    },
    toggle: () => update({ open: !get().open }),
    setWidth: (width) => update({ width: clampWidth(width) }),
    setMode: (mode) => update({ mode }),
  };
});

useAssistantPanel.subscribe((state, previous) => {
  if (state.open === previous.open) return;
  if (useChatPanel.getState().open !== state.open) {
    useChatPanel.setState({ open: state.open });
  }
});
useChatPanel.subscribe((state, previous) => {
  if (state.open === previous.open) return;
  useAssistantPanel.getState().setOpen(state.open);
});

export const assistantPanelUtils = {
  MIN_WIDTH,
  MAX_WIDTH,
  clampWidth,
};

export type AssistantMode = 'ask' | 'do';

type Saved = { open: boolean; width: number; mode: AssistantMode };

export type AssistantPanelState = Saved & {
  setOpen: (open: boolean) => void;
  toggle: () => void;
  setWidth: (width: number) => void;
  setMode: (mode: AssistantMode) => void;
};
