import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { nexapilotAuth } from './lib/auth';
import { NEXAPILOT_API_BASE } from './lib/common/client';
import { createCustomerAction } from './lib/actions/create-customer';
import { createInvoiceAction } from './lib/actions/create-invoice';
import { recordPaymentAction } from './lib/actions/record-payment';
import { listInvoicesAction } from './lib/actions/list-invoices';
import { listPaymentPromisesAction } from './lib/actions/list-payment-promises';

export const nexapilot = createPiece({
  displayName: 'NexaPilot',
  description:
    'Automated B2B overdue invoice follow-ups (Email, WhatsApp & SMS), payment-promise tracking, and accounts-receivable reconciliation.',
  auth: nexapilotAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://nexapilot.xyz/icons/icon-512.png',
  categories: [PieceCategory.ACCOUNTING],
  authors: ['seethefuturecompany'],
  actions: [
    createCustomerAction,
    createInvoiceAction,
    recordPaymentAction,
    listInvoicesAction,
    listPaymentPromisesAction,
    createCustomApiCallAction({
      baseUrl: () => NEXAPILOT_API_BASE,
      auth: nexapilotAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${String(auth).trim()}`,
      }),
    }),
  ],
  triggers: [],
});
