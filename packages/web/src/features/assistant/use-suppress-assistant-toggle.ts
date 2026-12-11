import { useEffect } from 'react';
import { create } from 'zustand';

const useSuppressions = create<{ count: number }>(() => ({ count: 0 }));

export function useSuppressAssistantToggle(active = true): void {
  useEffect(() => {
    if (!active) return;
    useSuppressions.setState((state) => ({ count: state.count + 1 }));
    return () =>
      useSuppressions.setState((state) => ({ count: state.count - 1 }));
  }, [active]);
}

export function useAssistantToggleSuppressed(): boolean {
  return useSuppressions((state) => state.count > 0);
}
