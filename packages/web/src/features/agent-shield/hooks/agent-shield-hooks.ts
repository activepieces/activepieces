import {
  ShieldCheck,
  ShieldRule,
  ShieldStage,
  TestShieldRequest,
} from '@activepieces/core-guardrails';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
  CURSOR_QUERY_PARAM,
  LIMIT_QUERY_PARAM,
} from '@/components/custom/data-table';
import { platformHooks } from '@/hooks/platform-hooks';

import { agentShieldApi } from '../api/agent-shield-api';

export const agentShieldHooks = {
  usePolicy: () => {
    const { platform } = platformHooks.useCurrentPlatform();
    return useQuery({
      queryKey: agentShieldKeys.policy,
      queryFn: () => agentShieldApi.getPolicy(),
      enabled: platform.plan.agentsEnabled,
    });
  },
  useSavePolicy: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (rules: ShieldRule[]) => agentShieldApi.savePolicy({ rules }),
      onSuccess: (policy) => {
        queryClient.setQueryData(agentShieldKeys.policy, policy);
        toast.success(t('Agent Shield policy saved'));
      },
    });
  },
  useResetPolicy: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: () => agentShieldApi.resetPolicy(),
      onSuccess: (policy) => {
        queryClient.setQueryData(agentShieldKeys.policy, policy);
        toast.success(t('Agent Shield policy reset to recommended'));
      },
    });
  },
  useTest: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: TestShieldRequest) => agentShieldApi.test(request),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: agentShieldKeys.events });
      },
    });
  },
  useEvents: () => {
    const [searchParams] = useSearchParams();
    const { platform } = platformHooks.useCurrentPlatform();
    return useQuery({
      queryKey: [...agentShieldKeys.events, searchParams.toString()],
      staleTime: 0,
      enabled: platform.plan.agentsEnabled,
      queryFn: () => {
        const limit = searchParams.get(LIMIT_QUERY_PARAM);
        return agentShieldApi.listEvents({
          cursor: searchParams.get(CURSOR_QUERY_PARAM) ?? undefined,
          limit: limit ? parseInt(limit) : undefined,
          stage: Object.values(ShieldStage).find(
            (stage) => stage === searchParams.get('stage'),
          ),
          check: Object.values(ShieldCheck).find(
            (check) => check === searchParams.get('check'),
          ),
        });
      },
    });
  },
};

const agentShieldKeys = {
  policy: ['agent-shield', 'policy'] as const,
  events: ['agent-shield', 'events'] as const,
};
