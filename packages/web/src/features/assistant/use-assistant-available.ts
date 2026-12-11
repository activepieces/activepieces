import { ApEdition, ApFlagId } from '@activepieces/shared';

import { useChatEnabled } from '@/features/workspace/lib/use-chat-on';
import { flagsHooks } from '@/hooks/flags-hooks';

export function useAssistantAvailable(): boolean {
  const chatEnabled = useChatEnabled();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  return chatEnabled && edition !== ApEdition.COMMUNITY;
}
