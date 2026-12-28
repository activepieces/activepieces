import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { checkVerificationAction } from './lib/actions/check-verification';
import { createVerificationAction } from './lib/actions/create-verification';
import { getEmailAction } from './lib/actions/get-email';
import { getSmsAction } from './lib/actions/get-sms';
import { getWhatsappAction } from './lib/actions/get-whatsapp';
import { listReceivedEmailsAction } from './lib/actions/list-received-emails';
import { listSentEmailsAction } from './lib/actions/list-sent-emails';
import { listSmsAction } from './lib/actions/list-sms';
import { listWhatsappAction } from './lib/actions/list-whatsapp';
import { nextVerificationChannelAction } from './lib/actions/next-verification-channel';
import { sendEmailAction } from './lib/actions/send-email';
import { sendEmailTemplateAction } from './lib/actions/send-email-template';
import { sendSmsAction } from './lib/actions/send-sms';
import { sendSmsTemplateAction } from './lib/actions/send-sms-template';
import { sendWhatsappAction } from './lib/actions/send-whatsapp';
import { sendWhatsappTemplateAction } from './lib/actions/send-whatsapp-template';
import { birdAuth } from './lib/auth';
import { birdClient } from './lib/common/client';

export const bird = createPiece({
  displayName: 'Bird',
  description:
    'Send email, SMS and WhatsApp messages, check their delivery, and send and check verification codes with Bird.',
  auth: birdAuth,
  minimumSupportedRelease: '0.92.0',
  logoUrl: 'https://cdn.activepieces.com/pieces/bird.png',
  categories: [PieceCategory.MARKETING, PieceCategory.COMMUNICATION],
  authors: ['michsk', 'kishanprmr'],
  actions: [
    getEmailAction,
    listSentEmailsAction,
    sendEmailAction,
    sendEmailTemplateAction,
    listReceivedEmailsAction,
    getSmsAction,
    listSmsAction,
    sendSmsAction,
    sendSmsTemplateAction,
    checkVerificationAction,
    createVerificationAction,
    nextVerificationChannelAction,
    getWhatsappAction,
    listWhatsappAction,
    sendWhatsappAction,
    sendWhatsappTemplateAction,
    createCustomApiCallAction({
      auth: birdAuth,
      baseUrl: (auth) => (auth ? birdClient.baseUrl({ auth }) : ''),
      authMapping: async (auth) => ({
        Authorization: `Bearer ${birdClient.accessToken({ auth })}`,
      }),
    }),
  ],
  triggers: [],
});
