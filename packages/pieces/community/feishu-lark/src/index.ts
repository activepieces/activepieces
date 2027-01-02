import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { feishuLarkSendMessageAction } from './lib/action/send-message.action';
import { feishuLarkAuth } from './lib/auth';

export const feishuLark = createPiece({
  displayName: 'Feishu / Lark',
  description: 'Send messages to Feishu / Lark groups via custom bot webhooks',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/feishu-lark.png',
  categories: [PieceCategory.COMMUNICATION],
  auth: feishuLarkAuth,
  actions: [feishuLarkSendMessageAction],
  authors: ['zhaoliang9898'],
  triggers: [],
});
