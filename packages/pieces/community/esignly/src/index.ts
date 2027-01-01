import { createPiece } from '@activepieces/pieces-framework';
import { esignlyAuth } from './lib/auth';
import { createFromTemplate } from './lib/actions/create-from-template';
import { listTemplates } from './lib/actions/list-templates';
import { getSigningRequest, listSigningRequests } from './lib/actions/signing-requests';

export const esignly = createPiece({
  displayName: 'eSignly',
  description: 'Legally binding electronic signatures, reusable templates, live status tracking, and AI contract workflows in 11 languages.',
  auth: esignlyAuth,
  logoUrl: 'https://www.esignly.com/images/logo-header.png',
  authors: ['esignly-hq'],
  actions: [createFromTemplate, listTemplates, getSigningRequest, listSigningRequests],
  triggers: [],
});
