import { stripeCreateCustomerAi } from './customers/create-customer';
import { stripeGetCustomer } from './customers/get-customer';
import { stripeUpdateCustomerAi } from './customers/update-customer';
import { stripeSearchCustomers } from './customers/search-customers';
import { stripeCreatePaymentIntentAi } from './payment-intents/create-payment-intent';
import { stripeGetPaymentIntent } from './payment-intents/get-payment-intent';
import { stripeCreateRefundAi } from './refunds/create-refund';
import { stripeCreateInvoiceAi } from './invoices/create-invoice';
import { stripeGetInvoice } from './invoices/get-invoice';
import { stripeCreateProductAi } from './products/create-product';
import { stripeCreatePriceAi } from './prices/create-price';
import { stripeCreateSubscriptionAi } from './subscriptions/create-subscription';
import { stripeCancelSubscriptionAi } from './subscriptions/cancel-subscription';
import { stripeSearchSubscriptionsAi } from './subscriptions/search-subscriptions';
import { stripeCreatePaymentLinkAi } from './payment-links/create-payment-link';
import { stripeDeactivatePaymentLinkAi } from './payment-links/deactivate-payment-link';
import { stripeGetPayout } from './balance/get-payout';
import { stripeListCustomers } from './customers/list-customers';
import { stripeConfirmPaymentIntent } from './payment-intents/confirm-payment-intent';
import { stripeCancelPaymentIntent } from './payment-intents/cancel-payment-intent';
import { stripeCapturePaymentIntent } from './payment-intents/capture-payment-intent';
import { stripeListPaymentIntents } from './payment-intents/list-payment-intents';
import { stripeSearchPaymentIntents } from './payment-intents/search-payment-intents';
import { stripeRetrieveCharge } from './charges/retrieve-charge';
import { stripeListCharges } from './charges/list-charges';
import { stripeSearchCharges } from './charges/search-charges';
import { stripeGetRefund } from './refunds/get-refund';
import { stripeListRefunds } from './refunds/list-refunds';
import { stripeListInvoices } from './invoices/list-invoices';
import { stripeSearchInvoices } from './invoices/search-invoices';
import { stripeFinalizeInvoice } from './invoices/finalize-invoice';
import { stripeSendInvoice } from './invoices/send-invoice';
import { stripeAddInvoiceLines } from './invoices/add-invoice-lines';
import { stripeListInvoiceLines } from './invoices/list-invoice-lines';
import { stripeCreateInvoiceItem } from './invoices/create-invoice-item';
import { stripeUpdateProduct } from './products/update-product';
import { stripeGetProduct } from './products/get-product';
import { stripeListProducts } from './products/list-products';
import { stripeSearchProducts } from './products/search-products';
import { stripeUpdatePrice } from './prices/update-price';
import { stripeGetPrice } from './prices/get-price';
import { stripeListPrices } from './prices/list-prices';
import { stripeSearchPrices } from './prices/search-prices';
import { stripeUpdateSubscription } from './subscriptions/update-subscription';
import { stripeGetSubscription } from './subscriptions/get-subscription';
import { stripeListSubscriptions } from './subscriptions/list-subscriptions';
import { stripeListSubscriptionItems } from './subscriptions/list-subscription-items';
import { stripeGetPaymentLink } from './payment-links/get-payment-link';
import { stripeListPaymentLinks } from './payment-links/list-payment-links';
import { stripeCreateCheckoutSession } from './checkout-sessions/create-checkout-session';
import { stripeGetCheckoutSession } from './checkout-sessions/get-checkout-session';
import { stripeListCheckoutSessions } from './checkout-sessions/list-checkout-sessions';
import { stripeCreatePaymentMethod } from './payment-methods/create-payment-method';
import { stripeAttachPaymentMethod } from './payment-methods/attach-payment-method';
import { stripeGetPaymentMethod } from './payment-methods/get-payment-method';
import { stripeListCustomerPaymentMethods } from './payment-methods/list-customer-payment-methods';
import { stripeCreateCoupon } from './coupons/create-coupon';
import { stripeGetCoupon } from './coupons/get-coupon';
import { stripeListCoupons } from './coupons/list-coupons';
import { stripeCreatePromotionCode } from './promotion-codes/create-promotion-code';
import { stripeGetPromotionCode } from './promotion-codes/get-promotion-code';
import { stripeListPromotionCodes } from './promotion-codes/list-promotion-codes';
import { stripeRetrieveBalance } from './balance/retrieve-balance';
import { stripeListBalanceTransactions } from './balance/list-balance-transactions';
import { stripeListPayouts } from './balance/list-payouts';
import { stripeCreateTaxRate } from './tax-rates/create-tax-rate';
import { stripeGetTaxRate } from './tax-rates/get-tax-rate';
import { stripeListTaxRates } from './tax-rates/list-tax-rates';
import { stripeCreateCreditNote } from './credit-notes/create-credit-note';
import { stripeVoidCreditNote } from './credit-notes/void-credit-note';
import { stripeGetCreditNote } from './credit-notes/get-credit-note';
import { stripeListCreditNotes } from './credit-notes/list-credit-notes';
import { stripeListEvents } from './events/list-events';
import { stripeGetEvent } from './events/get-event';
import { stripeGetDispute } from './disputes/get-dispute';
import { stripeListDisputes } from './disputes/list-disputes';
import { stripeListTransfers } from './balance/list-transfers';
import { stripeUpdateDispute } from './disputes/update-dispute';
import { stripeCloseDispute } from './disputes/close-dispute';

export const stripeAiActions = [
  stripeCreateCustomerAi,
  stripeGetCustomer,
  stripeUpdateCustomerAi,
  stripeSearchCustomers,
  stripeCreatePaymentIntentAi,
  stripeGetPaymentIntent,
  stripeCreateRefundAi,
  stripeCreateInvoiceAi,
  stripeGetInvoice,
  stripeCreateProductAi,
  stripeCreatePriceAi,
  stripeCreateSubscriptionAi,
  stripeCancelSubscriptionAi,
  stripeSearchSubscriptionsAi,
  stripeCreatePaymentLinkAi,
  stripeDeactivatePaymentLinkAi,
  stripeGetPayout,
  stripeListCustomers,
  stripeConfirmPaymentIntent,
  stripeCancelPaymentIntent,
  stripeCapturePaymentIntent,
  stripeListPaymentIntents,
  stripeSearchPaymentIntents,
  stripeRetrieveCharge,
  stripeListCharges,
  stripeSearchCharges,
  stripeGetRefund,
  stripeListRefunds,
  stripeListInvoices,
  stripeSearchInvoices,
  stripeFinalizeInvoice,
  stripeSendInvoice,
  stripeAddInvoiceLines,
  stripeListInvoiceLines,
  stripeCreateInvoiceItem,
  stripeUpdateProduct,
  stripeGetProduct,
  stripeListProducts,
  stripeSearchProducts,
  stripeUpdatePrice,
  stripeGetPrice,
  stripeListPrices,
  stripeSearchPrices,
  stripeUpdateSubscription,
  stripeGetSubscription,
  stripeListSubscriptions,
  stripeListSubscriptionItems,
  stripeGetPaymentLink,
  stripeListPaymentLinks,
  stripeCreateCheckoutSession,
  stripeGetCheckoutSession,
  stripeListCheckoutSessions,
  stripeCreatePaymentMethod,
  stripeAttachPaymentMethod,
  stripeGetPaymentMethod,
  stripeListCustomerPaymentMethods,
  stripeCreateCoupon,
  stripeGetCoupon,
  stripeListCoupons,
  stripeCreatePromotionCode,
  stripeGetPromotionCode,
  stripeListPromotionCodes,
  stripeRetrieveBalance,
  stripeListBalanceTransactions,
  stripeListPayouts,
  stripeCreateTaxRate,
  stripeGetTaxRate,
  stripeListTaxRates,
  stripeCreateCreditNote,
  stripeVoidCreditNote,
  stripeGetCreditNote,
  stripeListCreditNotes,
  stripeListEvents,
  stripeGetEvent,
  stripeGetDispute,
  stripeListDisputes,
  stripeListTransfers,
  stripeUpdateDispute,
  stripeCloseDispute,
];
