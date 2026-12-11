import { tryCatch } from '@activepieces/core-utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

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
    queryFn: () => listInbox({ projectId }),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

function useResolveAccessRequest({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: AccessDecision }) =>
      api.post<void>(`/v1/assistant/inbox/${id}/resolve`, { decision }),
    onSuccess: (_, { id }) => {
      queryClient.setQueryData<AssistantInboxItem[]>(
        queryKey(projectId),
        (items) => items?.filter((item) => item.id !== id),
      );
    },
  });
}

async function listInbox({
  projectId,
}: {
  projectId: string;
}): Promise<AssistantInboxItem[]> {
  const { data, error } = await tryCatch(() =>
    api.get<{ data: AssistantInboxItem[] }>('/v1/assistant/inbox', {
      projectId,
    }),
  );
  if (error) {
    return [];
  }
  return data.data;
}

function queryKey(projectId: string) {
  return ['assistant-inbox', projectId];
}

export const assistantInbox = {
  useAssistantInbox,
  useResolveAccessRequest,
};

export type AccessDecision = 'APPROVE' | 'DECLINE';

export type ProposedFixItem = {
  id: string;
  type: 'PROPOSED_FIX';
  created: string;
  flowId: string;
  flowName: string;
  runId: string;
  summary: string;
};

export type AiQuestionItem = {
  id: string;
  type: 'AI_QUESTION';
  created: string;
  chatId: string;
  chatTitle: string;
  question: string;
};

export type AccessRequestItem = {
  id: string;
  type: 'ACCESS_REQUEST';
  created: string;
  requester: { id: string; name: string; email: string };
  resource: {
    kind: 'FLOW' | 'TABLE' | 'CONNECTION' | 'SPACE';
    id: string;
    name: string;
  };
  access: 'VIEW' | 'EDIT' | 'USE';
  reason: string | null;
};

export type AssistantInboxItem =
  | ProposedFixItem
  | AiQuestionItem
  | AccessRequestItem;
