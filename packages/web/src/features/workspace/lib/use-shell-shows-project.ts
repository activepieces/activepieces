import { useEmbedding } from '@/components/providers/embed-provider';

import { windowSizeHooks } from './window-size-hooks';

export function useShellShowsProject(): boolean {
  const { embedState } = useEmbedding();
  const phone = windowSizeHooks.useIsPhone();
  return !embedState.isEmbedded && !phone;
}
