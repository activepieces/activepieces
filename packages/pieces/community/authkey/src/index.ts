import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { authkeyAuth } from './lib/auth';
import { makeVoiceCallAction } from './lib/actions/make-voice-call';
import { sendEmailAction } from './lib/actions/send-email';
import { sendOtpAction } from './lib/actions/send-otp';
import { sendSmsAction } from './lib/actions/send-sms';
import { sendSmsTemplateAction } from './lib/actions/send-sms-template';
import { sendWhatsappAction } from './lib/actions/send-whatsapp';
import { verifyOtpAction } from './lib/actions/verify-otp';

export const authkey = createPiece({
  displayName: 'Authkey',
  description: 'Send SMS, WhatsApp, voice calls and email, and send and verify OTPs.',
  auth: authkeyAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/authkey.png',
  categories: [PieceCategory.COMMUNICATION, PieceCategory.MARKETING],
  authors: ['tanu2525'],
  actions: [
    sendSmsAction,
    sendSmsTemplateAction,
    sendWhatsappAction,
    makeVoiceCallAction,
    sendEmailAction,
    sendOtpAction,
    verifyOtpAction,
  ],
  triggers: [],
});
 