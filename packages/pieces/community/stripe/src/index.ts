import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { stripeAuth } from './lib/auth';
import { stripeClient } from './lib/common/client';
import { stripeAiActions } from './lib/actions/ai';
import { stripeCreateCustomer } from './lib/actions/create-customer';
import { stripeCreateInvoice } from './lib/actions/create-invoice';
import { stripeRetrieveCustomer } from './lib/actions/retrieve-customer';
import { stripeSearchCustomer } from './lib/actions/search-customer';
import { stripeNewCustomer } from './lib/triggers/new-customer';
import { stripeNewPayment } from './lib/triggers/new-payment';
import { stripeNewSubscription } from './lib/triggers/new-subscription';
import { stripePaymentFailed } from './lib/triggers/payment-failed';
import { stripeSearchSubscriptions } from './lib/actions/search-subscriptions';
import { stripeNewCharge } from './lib/triggers/new-charge';
import { stripeNewInvoice } from './lib/triggers/new-invoice';
import { stripeInvoicePaymentFailed } from './lib/triggers/invoice-payment-failed';
import { stripeCanceledSubscription } from './lib/triggers/canceled-subscription';
import { stripeNewRefund } from './lib/triggers/new-refund';
import { stripeNewDispute } from './lib/triggers/new-dispute';
import { stripeNewPaymentLink } from './lib/triggers/new-payment-link';
import { stripeUpdatedSubscription } from './lib/triggers/updated-subscription';
import { stripeCheckoutSessionCompleted } from './lib/triggers/checkout-session-completed';
import { stripeUpdateCustomer } from './lib/actions/update-customer';
import { stripeCreatePaymentIntent } from './lib/actions/create-payment-intent';
import { stripeCreateProduct } from './lib/actions/create-product';
import { stripeCreatePrice } from './lib/actions/create-price';
import { stripeCreateSubscription } from './lib/actions/create-subscription';
import { stripeCancelSubscription } from './lib/actions/cancel-subscription';
import { stripeRetrieveInvoice } from './lib/actions/retrieve-invoice';
import { stripeRetrievePayout } from './lib/actions/retrieve-payout';
import { stripeCreateRefund } from './lib/actions/create-refund';
import { stripeCreatePaymentLink } from './lib/actions/create-payment-link';
import { stripeDeactivatePaymentLink } from './lib/actions/deactivate-payment-link';
import { stripeRetrievePaymentIntent } from './lib/actions/retrieve-payment-intent';
import { stripeFindInvoice } from './lib/actions/find-invoice';

export const stripe = createPiece({
  displayName: 'Stripe',
  description: 'Online payment processing for internet businesses',

  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/stripe.png',
  authors: [
    'lldiegon',
    'doskyft',
    'kishanprmr',
    'MoShizzle',
    'AbdulTheActivePiecer',
    'khaledmashaly',
    'abuaboud',
    'Prabhukiran161',
    'sanket-a11y',
    'ibrahim-abuznaid',
  ],
  categories: [PieceCategory.COMMERCE, PieceCategory.PAYMENT_PROCESSING],
  auth: stripeAuth,
  actions: [
    stripeCreateCustomer,
    stripeCreateInvoice,
    stripeSearchCustomer,
    stripeSearchSubscriptions,
    stripeRetrieveCustomer,
    stripeUpdateCustomer,
    stripeCreatePaymentIntent,
    stripeCreateProduct,
    stripeCreatePrice,
    stripeCreateSubscription,
    stripeCancelSubscription,
    stripeRetrieveInvoice,
    stripeRetrievePayout,
    stripeCreateRefund,
    stripeCreatePaymentLink,
    stripeDeactivatePaymentLink,
    stripeRetrievePaymentIntent,
    stripeFindInvoice,
    ...stripeAiActions,
    createCustomApiCallAction({
      baseUrl: () => stripeClient.baseUrl(),
      auth: stripeAuth,
      authMapping: async (auth) => stripeClient.authHeaders({ auth }),
      props: {
        url: {
          description: `Full URL, or a path relative to ${stripeClient.baseUrl()}`,
          placeholder: '/customers',
        },
        body: {
          description: 'Stripe reads form-encoded fields, not JSON.',
        },
      },
    }),
  ],
  triggers: [
    stripeNewPayment,
    stripeNewCustomer,
    stripePaymentFailed,
    stripeNewSubscription,
    stripeNewCharge,
    stripeNewInvoice,
    stripeInvoicePaymentFailed,
    stripeCanceledSubscription,
    stripeNewRefund,
    stripeNewDispute,
    stripeNewPaymentLink,
    stripeUpdatedSubscription,
    stripeCheckoutSessionCompleted,
  ],
});
