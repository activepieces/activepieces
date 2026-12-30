import { HttpMethod } from '@activepieces/pieces-common';
import { DropdownState, Property } from '@activepieces/pieces-framework';
import { Stripe } from 'stripe';
import { stripeAuth } from '../auth';
import { stripeClient } from './client';
import { stripeUtils } from './utils';
import {
  StripeCustomerSearchResult,
  StripePaymentIntentSearchResult,
  StripePayout,
  StripeProductSearchResult,
} from './types';

function invoice<R extends boolean>({
  required,
  displayName = 'Invoice',
  description,
}: PropParams<R>) {
  return Property.Dropdown({
    auth: stripeAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }): Promise<DropdownState<string>> => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Please connect your account first',
        });
      }

      try {
        const client = stripeClient.create({ auth });

        const invoices = await client.invoices.list({
          limit: 100,
          expand: ['data.customer'],
        });

        return {
          disabled: false,
          options: invoices.data
            .map((invoice) => {
              const customer = expandedCustomer({ customer: invoice.customer });
              const customerName =
                customer?.name || customer?.email || 'Unknown Customer';
              const amount = stripeUtils.fromStripeAmount({
                amount: invoice.total,
                currency: invoice.currency,
              });
              const label = `Invoice #${
                invoice.number || invoice.id
              } for ${customerName} (${amount} ${invoice.currency.toUpperCase()})`;
              return {
                value: invoice.id,
                label: label,
              };
            })
            .filter(
              (option): option is { value: string; label: string } =>
                option.value !== undefined && option.value !== null
            ),
        };
      } catch (error) {
        return disabledOptions({
          placeholder: 'Failed to load invoices. Check your connection.',
        });
      }
    },
  });
}

function customer<R extends boolean>({
  required,
  displayName = 'Customer',
  description,
}: PropParams<R>) {
  return Property.Dropdown({
    auth: stripeAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth, searchValue }): Promise<DropdownState<string>> => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Please connect your account first',
        });
      }

      const response = await stripeClient.request<{
        data: StripeCustomerSearchResult[];
      }>({
        auth,
        method: HttpMethod.GET,
        path: searchValue ? '/customers/search' : '/customers',
        query: searchValue
          ? {
              query: `name~"${searchValue}" OR email~"${searchValue}"`,
              limit: '100',
            }
          : { limit: '100' },
      });

      return {
        disabled: false,
        options: response.data.map((customer: StripeCustomerSearchResult) => ({
          value: customer.id,
          label: `${customer.name || customer.id} (${
            customer.email || 'No Email'
          })`,
        })),
      };
    },
  });
}

function product<R extends boolean>({
  required,
  displayName = 'Product',
  description,
}: PropParams<R>) {
  return Property.Dropdown({
    auth: stripeAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth, searchValue }): Promise<DropdownState<string>> => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Please connect your account first',
        });
      }

      let query = "active:'true'";
      if (searchValue) {
        query += ` AND name~"${searchValue}"`;
      }

      const response = await stripeClient.request<{
        data: StripeProductSearchResult[];
      }>({
        auth,
        method: HttpMethod.GET,
        path: '/products/search',
        query: {
          query: query,
          limit: '100',
        },
      });

      return {
        disabled: false,
        options: response.data.map((prod: StripeProductSearchResult) => ({
          value: prod.id,
          label: prod.name,
        })),
      };
    },
  });
}

function subscription<R extends boolean>({
  required,
  displayName = 'Subscription',
  description,
}: PropParams<R>) {
  return Property.Dropdown({
    auth: stripeAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }): Promise<DropdownState<string>> => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Please connect your account first',
        });
      }
      try {
        const client = stripeClient.create({ auth });

        const subscriptions = await client.subscriptions
          .list({
            limit: 100,
            expand: ['data.customer'],
          })
          .autoPagingToArray({ limit: 1000 });

        return {
          disabled: false,
          options: subscriptions
            .filter((sub) => sub.status !== 'canceled')
            .map((sub) => {
              const customer = expandedCustomer({ customer: sub.customer });
              const customerInfo =
                customer?.name || customer?.email || 'Unknown Customer';

              const label = `Subscription for ${customerInfo} (${sub.id})`;

              return {
                value: sub.id,
                label: label,
              };
            }),
        };
      } catch (error) {
        return disabledOptions({
          placeholder: 'Failed to load subscriptions. Check your connection.',
        });
      }
    },
  });
}

function payout<R extends boolean>({
  required,
  displayName = 'Payout',
  description,
}: PropParams<R>) {
  return Property.Dropdown({
    auth: stripeAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Please connect your account first',
        });
      }
      const response = await stripeClient.request<{ data: StripePayout[] }>({
        auth,
        method: HttpMethod.GET,
        path: '/payouts',
        query: {
          limit: '100',
        },
      });
      return {
        disabled: false,
        options: response.data.map((payout) => {
          const arrivalDate = new Date(
            payout.arrival_date * 1000
          ).toLocaleDateString();
          const amount = stripeUtils.fromStripeAmount({
            amount: payout.amount,
            currency: payout.currency,
          });
          const label = `Payout on ${arrivalDate} - ${amount} ${payout.currency.toUpperCase()} (${
            payout.status
          })`;
          return {
            value: payout.id,
            label: label,
          };
        }),
      };
    },
  });
}

function paymentIntent<R extends boolean>({
  required,
  displayName = 'Payment',
  description = 'Only successful payments are listed.',
}: PropParams<R>) {
  return Property.Dropdown({
    auth: stripeAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth, searchValue }): Promise<DropdownState<string>> => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Please connect your account first',
        });
      }

      let query = "status:'succeeded'";
      if (searchValue) {
        query += ` AND customer.email~"${searchValue}"`;
      }

      const response = await stripeClient.request<{
        data: StripePaymentIntentSearchResult[];
      }>({
        auth,
        method: HttpMethod.GET,
        path: '/payment_intents/search',
        query: {
          query: query,
          'expand[]': 'data.customer',
          limit: '100',
        },
      });

      return {
        disabled: false,
        options: response.data.map(
          (intent: StripePaymentIntentSearchResult) => {
            const customerInfo =
              intent.customer?.name ||
              intent.customer?.email ||
              'Unknown Customer';
            const amount = stripeUtils.fromStripeAmount({
              amount: intent.amount,
              currency: intent.currency,
            });
            const label = `Payment from ${customerInfo} - ${amount} ${intent.currency.toUpperCase()}`;
            return {
              value: intent.id,
              label: label,
            };
          }
        ),
      };
    },
  });
}

function paymentLink<R extends boolean>({
  required,
  displayName = 'Payment Link',
  description,
}: PropParams<R>) {
  return Property.Dropdown({
    auth: stripeAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Please connect your account first',
        });
      }
      try {
        const client = stripeClient.create({ auth });
        const paymentLinks = await client.paymentLinks.list({
          active: true,
          limit: 100,
        });

        return {
          disabled: false,
          options: paymentLinks.data.map((link) => ({
            value: link.id,
            label: link.url,
          })),
        };
      } catch (e) {
        return disabledOptions({
          placeholder: 'Failed to load payment links. Check your connection.',
        });
      }
    },
  });
}

function expandedCustomer({
  customer,
}: {
  customer: string | Stripe.Customer | Stripe.DeletedCustomer | null;
}): Stripe.Customer | null {
  if (customer === null || typeof customer === 'string' || customer.deleted) {
    return null;
  }
  return customer;
}

function disabledOptions({
  placeholder,
}: {
  placeholder: string;
}): DropdownState<never> {
  return { disabled: true, options: [], placeholder };
}

export const stripeProps = {
  invoice,
  customer,
  product,
  subscription,
  payout,
  paymentIntent,
  paymentLink,
};

export type PropParams<R extends boolean> = {
  required: R;
  displayName?: string;
  description?: string;
};
