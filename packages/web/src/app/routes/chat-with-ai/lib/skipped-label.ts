import { t } from 'i18next';

import { AnyToolPart, chatPartUtils } from '@/features/chat/lib/chat-types';

export function skippedLabelOf(toolPart: AnyToolPart): string {
  if (toolPart.state === 'input-streaming') return t('Skipped');
  const input = toolPart.input;
  switch (chatPartUtils.getToolPartName(toolPart)) {
    case 'ap_show_questions':
      return t('Skipped the questions');
    case 'ap_show_mcp_reconnect':
      return typeof input === 'object' &&
        input !== null &&
        'displayName' in input &&
        typeof input.displayName === 'string'
        ? t('Skipped reconnecting {name}', { name: input.displayName })
        : t('Skipped reconnecting');
    case 'ap_show_project_picker':
      return t('Skipped picking a project');
    case 'ap_show_connection_required':
    case 'ap_show_connection_picker':
      return t('Skipped picking an account');
    default:
      return t('Skipped');
  }
}
