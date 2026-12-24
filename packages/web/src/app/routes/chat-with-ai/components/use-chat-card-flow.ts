import { skipToken, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

import { flowsApi } from '@/features/flows/api/flows-api';

export function useChatCardFlow({ flowId }: { flowId: string | undefined }) {
  return useQuery({
    queryKey: ['chat-card-flow', flowId],
    queryFn: flowId
      ? async () => {
          try {
            return { flow: await flowsApi.get(flowId), isGone: false };
          } catch (err) {
            if (isAxiosError(err) && err.response?.status === 404) {
              return { flow: null, isGone: true };
            }
            throw err;
          }
        }
      : skipToken,
    retry: false,
  });
}
