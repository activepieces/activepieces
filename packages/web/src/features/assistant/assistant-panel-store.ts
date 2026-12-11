import { isObject } from '@activepieces/core-utils';
import { create } from 'zustand';

import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import { safeStorage } from '@/lib/safe-storage';

const STORAGE_KEY = 'assistant-panel';
const MIN_WIDTH = 360;
const MAX_WIDTH = 560;
const DEFAULT_WIDTH = 400;

function clampWidth(width: number): number {
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));
}

function readSaved(): Saved {
  const saved = safeStorage.readJson({ area: 'local', key: STORAGE_KEY });
  if (!isObject(saved)) return { open: false, width: DEFAULT_WIDTH };
  return {
    open: saved.open === true,
    width:
      typeof saved.width === 'number' ? clampWidth(saved.width) : DEFAULT_WIDTH,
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
    if (!windowSizeHooks.isPhone()) save(get());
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

let wasPhone = windowSizeHooks.isPhone();
windowSizeHooks.subscribe(() => {
  const phone = windowSizeHooks.isPhone();
  if (wasPhone && !phone) {
    useAssistantPanel.setState({ open: readSaved().open });
  }
  wasPhone = phone;
});

export const assistantPanelUtils = {
  MIN_WIDTH,
  MAX_WIDTH,
  clampWidth,
};

type Saved = { open: boolean; width: number };

export type AssistantPanelState = Saved & {
  setOpen: (open: boolean) => void;
  toggle: () => void;
  setWidth: (width: number) => void;
};
