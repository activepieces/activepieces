import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';

import { addChargeToSubscription } from './lib/actions/add-charge-to-subscription';
import { cancelSubscription } from './lib/actions/cancel-subscription';
import { createCustomer } from './lib/actions/create-customer';
import { createSubscription } from './lib/actions/create-subscription';
import { getCustomer } from './lib/actions/get-customer';
import { getInvoice } from './lib/actions/get-invoice';
import { getSubscription } from './lib/actions/get-subscription';
import { getTransaction } from './lib/actions/get-transaction';
import { listTransactions } from './lib/actions/list-transactions';
import { pauseSubscription } from './lib/actions/pause-subscription';
import { resumeSubscription } from './lib/actions/resume-subscription';
import { updateSubscriptionItem } from './lib/actions/update-subscription-item';
import { listCustomers } from './lib/actions/list-customers';
import { listInvoices } from './lib/actions/list-invoices';
import { listItemPrices } from './lib/actions/list-item-prices';
import { listSubscriptions } from './lib/actions/list-subscriptions';
import { reactivateSubscription } from './lib/actions/reactivate-subscription';
import { updateCustomer } from './lib/actions/update-customer';
import { chargebeeAuth } from './lib/auth';
import {
  getChargebeeAuthHeader,
  getChargebeeBaseUrl,
} from './lib/common/client';
import { customerCreated } from './lib/triggers/customer-created';
import { invoiceGenerated } from './lib/triggers/invoice-generated';
import { paymentFailed } from './lib/triggers/payment-failed';
import { paymentSucceeded } from './lib/triggers/payment-succeeded';
import { subscriptionCancelled } from './lib/triggers/subscription-cancelled';
import { subscriptionChanged } from './lib/triggers/subscription-changed';
import { subscriptionCreated } from './lib/triggers/subscription-created';
import { subscriptionRenewed } from './lib/triggers/subscription-renewed';

export const chargebee = createPiece({
  displayName: 'Chargebee',
  description:
    'Subscription billing and revenue operations platform for managing customers and subscriptions.',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/chargebee.png',
  authors: ['Harmatta', 'sanket-a11y', 'OdaiAhmed99'],
  categories: [PieceCategory.ACCOUNTING, PieceCategory.PAYMENT_PROCESSING],
  auth: chargebeeAuth,
  actions: [
    createSubscription,
    cancelSubscription,
    createCustomer,
    getCustomer,
    updateCustomer,
    listCustomers,
    getSubscription,
    listSubscriptions,
    reactivateSubscription,
    listItemPrices,
    listInvoices,
    getInvoice,
    pauseSubscription,
    resumeSubscription,
    updateSubscriptionItem,
    addChargeToSubscription,
    listTransactions,
    getTransaction,
    createCustomApiCallAction({
      auth: chargebeeAuth,
      baseUrl: (auth) => getChargebeeBaseUrl(auth?.props.site ?? ''),
      authMapping: async (auth) => ({
        Authorization: getChargebeeAuthHeader(auth?.props?.api_key ?? ''),
      }),
    }),
  ],
  triggers: [
    subscriptionCreated,
    subscriptionCancelled,
    subscriptionRenewed,
    subscriptionChanged,
    paymentSucceeded,
    paymentFailed,
    invoiceGenerated,
    customerCreated,
  ],
});
