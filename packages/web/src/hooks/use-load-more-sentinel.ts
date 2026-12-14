import { useCallback } from 'react';

export function useLoadMoreSentinel({
  enabled,
  loadMore,
}: {
  enabled: boolean;
  loadMore: () => void;
}) {
  return useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !enabled) {
        return;
      }
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadMore();
        }
      });
      observer.observe(node);
      return () => observer.disconnect();
    },
    [enabled, loadMore],
  );
}
