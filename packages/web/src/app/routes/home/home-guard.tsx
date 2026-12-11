import { Navigate } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import { useChatEnabled } from '@/features/workspace/lib/use-chat-on';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { canSeeHome, determineDefaultRoute } from '@/lib/route-utils';

export function useHomeGuard() {
  const { checkAccess } = useAuthorization();
  const { embedState } = useEmbedding();
  const chatEnabled = useChatEnabled();
  if (embedState.isEmbedded || !canSeeHome(checkAccess)) {
    return (
      <Navigate
        replace
        to={determineDefaultRoute({
          checkAccess,
          chatEnabled,
          embedded: embedState.isEmbedded,
        })}
      />
    );
  }
  return null;
}
