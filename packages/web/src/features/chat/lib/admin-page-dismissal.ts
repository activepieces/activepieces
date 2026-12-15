import { create } from 'zustand';

const useDismissedKeys = create<{ keys: ReadonlySet<string> }>(() => ({
  keys: new Set(),
}));

export const adminPageDismissal = {
  useIsDismissed: (key: string | undefined) =>
    useDismissedKeys((state) => key !== undefined && state.keys.has(key)),
  isDismissed: (key: string) => useDismissedKeys.getState().keys.has(key),
  dismiss: (key: string) =>
    useDismissedKeys.setState((state) => ({
      keys: new Set([...state.keys, key]),
    })),
  reset: () => useDismissedKeys.setState({ keys: new Set() }),
};
