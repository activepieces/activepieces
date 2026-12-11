import { isObject } from '@activepieces/core-utils';
import { create } from 'zustand';

import { safeStorage } from '@/lib/safe-storage';

function clampWidth(width: number): number {
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));
}

function readSaved(): Saved {
  const saved = safeStorage.readJson({ area: 'local', key: STORAGE_KEY });
  if (!isObject(saved)) return DEFAULTS;
  return {
    open: saved.open === true,
    width:
      typeof saved.width === 'number'
        ? clampWidth(saved.width)
        : DEFAULTS.width,
  };
}

function save({ open, width }: Saved): void {
  safeStorage.writeJson({
    area: 'local',
    key: STORAGE_KEY,
    value: { open, width },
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
  };
});

export const assistantPanelUtils = {
  MIN_WIDTH: 360,
  MAX_WIDTH: 560,
  clampWidth,
};

const STORAGE_KEY = 'assistant-panel';
const MIN_WIDTH = 360;
const MAX_WIDTH = 560;
const DEFAULTS: Saved = { open: false, width: 400 };

type Saved = { open: boolean; width: number };

export type AssistantPanelState = Saved & {
  setOpen: (open: boolean) => void;
  toggle: () => void;
  setWidth: (width: number) => void;
};
