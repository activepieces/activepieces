import {
  ListShieldEventsRequest,
  SaveShieldPolicyRequest,
  ShieldEventsPage,
  ShieldPolicy,
  TestShieldRequest,
  TestShieldResponse,
} from '@activepieces/core-guardrails';

import { api } from '@/lib/api';

export const agentShieldApi = {
  getPolicy() {
    return api.get<ShieldPolicy>('/v1/agent-shield/policy');
  },
  savePolicy(request: SaveShieldPolicyRequest) {
    return api.post<ShieldPolicy>('/v1/agent-shield/policy', request);
  },
  resetPolicy() {
    return api.delete<ShieldPolicy>('/v1/agent-shield/policy');
  },
  test(request: TestShieldRequest) {
    return api.post<TestShieldResponse>('/v1/agent-shield/test', request);
  },
  listEvents(request: ListShieldEventsRequest) {
    return api.get<ShieldEventsPage>('/v1/agent-shield/events', request);
  },
};
