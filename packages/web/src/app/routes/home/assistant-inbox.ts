import { tryCatch } from '@activepieces/core-utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

import { api } from '@/lib/api';

function useAssistantInbox({
  projectId,
  enabled,
}: {
  projectId: string;
  enabled: boolean;
}) {
  return useQuery({
    queryKey: queryKey(projectId),
    queryFn: () => getAttention({ projectId }),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

function useResolveAccessRequest({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: AccessDecision }) =>
      api.post<void>(`/v1/home/attention/access-requests/${id}/resolve`, {
        decision,
      }),
    onSuccess: (_, { id }) => {
      queryClient.setQueryData<HomeAttention>(
        queryKey(projectId),
        (attention) =>
          attention && {
            ...attention,
            accessRequests: attention.accessRequests.filter(
              (request) => request.id !== id,
            ),
          },
      );
    },
    onError: () => {
      toast.error(t('Couldn’t save your answer. Try again.'));
    },
  });
}

async function getAttention({
  projectId,
}: {
  projectId: string;
}): Promise<HomeAttention> {
  const { data, error } = await tryCatch(() =>
    api.get<HomeAttention>('/v1/home/attention', { projectId }),
  );
  if (error) {
    return EMPTY;
  }
  return data;
}

function queryKey(projectId: string) {
  return ['home-attention', projectId];
}

function requesterName(request: AccessRequest): string {
  const name = [request.requester.firstName, request.requester.lastName]
    .filter(Boolean)
    .join(' ');
  return name || request.requester.email;
}

export const assistantInbox = {
  useAssistantInbox,
  useResolveAccessRequest,
  requesterName,
};

const EMPTY: HomeAttention = {
  proposedFixes: [],
  accessRequests: [],
  aiQuestions: [],
};

export type AccessDecision = 'APPROVE' | 'DECLINE';

export type ProposedFix = {
  id: string;
  flowId: string;
  flowName: string;
  runId: string;
  summary: string;
  chatId: string;
  created: string;
};

export type AiQuestion = {
  id: string;
  chatId: string;
  chatTitle: string;
  question: string;
  created: string;
};

export type AccessRequest = {
  id: string;
  requester: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  resourceType: 'flow' | 'project' | 'connection';
  resourceId: string;
  resourceName: string;
  role?: string | null;
  message: string | null;
  created: string;
};

export type HomeAttention = {
  proposedFixes: ProposedFix[];
  accessRequests: AccessRequest[];
  aiQuestions: AiQuestion[];
};
