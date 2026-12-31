/// <reference types="vitest/globals" />

const { sendRequest } = vi.hoisted(() => ({ sendRequest: vi.fn() }));

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('@activepieces/pieces-common')
  >();
  return {
    ...actual,
    httpClient: {
      sendRequest: (...args: unknown[]) => sendRequest(...args),
    },
  };
});

vi.mock('../src/lib/auth', () => ({ stripeAuth: { type: 'SECRET_TEXT' } }));

import { HttpMethod } from '@activepieces/pieces-common';
import {
  Action,
  AppConnectionType,
  createMockActionContext,
  InputProperty,
  InputPropertyMap,
  PropertyType,
} from '@activepieces/pieces-framework';
import { stripeUpdateProduct } from '../src/lib/actions/ai/products/update-product';
import { stripeUpdatePrice } from '../src/lib/actions/ai/prices/update-price';
import { stripeUpdateSubscription } from '../src/lib/actions/ai/subscriptions/update-subscription';
import { stripeFinalizeInvoice } from '../src/lib/actions/ai/invoices/finalize-invoice';
import { stripeCreateProductAi } from '../src/lib/actions/ai/products/create-product';
import { stripeCreatePromotionCode } from '../src/lib/actions/ai/promotion-codes/create-promotion-code';
import { stripeCapturePaymentIntent } from '../src/lib/actions/ai/payment-intents/capture-payment-intent';

const auth: { type: AppConnectionType.SECRET_TEXT; secret_text: string } = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'sk_test_dummy',
};

const sentBody = () => sendRequest.mock.calls.at(-1)?.[0].body;
const sentUrl = () => sendRequest.mock.calls.at(-1)?.[0].url;
const sentMethod = () => sendRequest.mock.calls.at(-1)?.[0].method;

function fillLikeAgentPath({
  action,
  input,
}: {
  action: Action;
  input: Record<string, unknown>;
}): Record<string, unknown> {
  const defaults: Record<string, unknown> = {};
  for (const [name, prop] of Object.entries<InputProperty>(action.props)) {
    if (prop.required) continue;
    if (prop.type === PropertyType.CHECKBOX) {
      defaults[name] = prop.defaultValue ?? false;
    } else if (prop.type === PropertyType.ARRAY) {
      defaults[name] = [];
    } else if (prop.type === PropertyType.DYNAMIC) {
      defaults[name] = {};
    }
  }
  return { ...defaults, ...input };
}

function runAction({
  action,
  propsValue,
}: {
  action: Action;
  propsValue: Record<string, unknown>;
}) {
  sendRequest.mockResolvedValueOnce({ body: {} });
  return action.run({
    ...createMockActionContext<InputPropertyMap>({ propsValue }),
    auth,
    propsValue,
  });
}

function runLikeAgent({
  action,
  input,
}: {
  action: Action;
  input: Record<string, unknown>;
}) {
  return runAction({
    action,
    propsValue: fillLikeAgentPath({ action, input }),
  });
}

function optionalCheckboxes({ action }: { action: Action }): string[] {
  return Object.entries<InputProperty>(action.props)
    .filter(([, prop]) => prop.type === PropertyType.CHECKBOX && !prop.required)
    .map(([name]) => name);
}

function optionValues({
  action,
  field,
}: {
  action: Action;
  field: string;
}): unknown[] {
  const prop = action.props[field];
  if (prop.type !== PropertyType.STATIC_DROPDOWN) return [];
  return prop.options.options.map((option) => option.value);
}

beforeEach(() => sendRequest.mockReset());

describe('fields the agent path would fill with false', () => {
  test.each([
    ['update_product', stripeUpdateProduct],
    ['update_price', stripeUpdatePrice],
    ['update_subscription', stripeUpdateSubscription],
    ['finalize_invoice', stripeFinalizeInvoice],
  ])('%s has no optional Checkbox', (_name, action) => {
    expect(optionalCheckboxes({ action })).toEqual([]);
  });
});

describe('the Yes, No and Leave unchanged dropdowns', () => {
  test.each([
    ['update_product', stripeUpdateProduct, 'active'],
    ['update_price', stripeUpdatePrice, 'active'],
    ['update_subscription', stripeUpdateSubscription, 'cancel_at_period_end'],
    ['finalize_invoice', stripeFinalizeInvoice, 'auto_advance'],
  ])(
    '%s keeps true and false as option values, so booleans saved before still match',
    (_name, action, field) => {
      expect(optionValues({ action, field })).toEqual([
        true,
        false,
        'unchanged',
      ]);
    }
  );
});

describe('an agent call that leaves the boolean out', () => {
  test('renaming a product does not archive it', async () => {
    await runLikeAgent({
      action: stripeUpdateProduct,
      input: {
        product_id: 'prod_1',
        name: 'New name',
      },
    });

    expect(sentMethod()).toBe(HttpMethod.POST);
    expect(sentUrl()).toBe('https://api.stripe.com/v1/products/prod_1');
    expect(sentBody()).toEqual({ name: 'New name' });
  });

  test('changing a price nickname does not archive the price', async () => {
    await runLikeAgent({
      action: stripeUpdatePrice,
      input: {
        price_id: 'price_1',
        nickname: 'Monthly',
      },
    });

    expect(sentMethod()).toBe(HttpMethod.POST);
    expect(sentUrl()).toBe('https://api.stripe.com/v1/prices/price_1');
    expect(sentBody()).toEqual({ nickname: 'Monthly' });
  });

  test('updating subscription metadata keeps a scheduled cancellation', async () => {
    await runLikeAgent({
      action: stripeUpdateSubscription,
      input: {
        subscription_id: 'sub_1',
        metadata: { plan: 'gold' },
      },
    });

    expect(sentMethod()).toBe(HttpMethod.POST);
    expect(sentUrl()).toBe('https://api.stripe.com/v1/subscriptions/sub_1');
    expect(sentBody()).toEqual({ 'metadata[plan]': 'gold' });
  });

  test('finalizing an invoice keeps its automatic collection setting', async () => {
    await runLikeAgent({
      action: stripeFinalizeInvoice,
      input: { invoice_id: 'in_1' },
    });

    expect(sentMethod()).toBe(HttpMethod.POST);
    expect(sentUrl()).toBe('https://api.stripe.com/v1/invoices/in_1/finalize');
    expect(sentBody()).toEqual({});
  });

  test('a new product is created active', async () => {
    await runLikeAgent({
      action: stripeCreateProductAi,
      input: { name: 'Widget' },
    });

    expect(sentMethod()).toBe(HttpMethod.POST);
    expect(sentUrl()).toBe('https://api.stripe.com/v1/products');
    expect(sentBody()).toEqual({ name: 'Widget', active: true });
  });

  test('a new promotion code is created active', async () => {
    await runLikeAgent({
      action: stripeCreatePromotionCode,
      input: { coupon: 'SUMMER' },
    });

    expect(sentMethod()).toBe(HttpMethod.POST);
    expect(sentUrl()).toBe('https://api.stripe.com/v1/promotion_codes');
    expect(sentBody()).toEqual({ coupon: 'SUMMER', active: true });
  });

  test('a capture does not send final_capture, so it works without multicapture', async () => {
    await runLikeAgent({
      action: stripeCapturePaymentIntent,
      input: {
        payment_intent_id: 'pi_1',
      },
    });

    expect(sentMethod()).toBe(HttpMethod.POST);
    expect(sentUrl()).toBe(
      'https://api.stripe.com/v1/payment_intents/pi_1/capture'
    );
    expect(sentBody()).toEqual({});
  });
});

describe('an agent call that sets the boolean', () => {
  test('Leave unchanged sends nothing for that field', async () => {
    await runLikeAgent({
      action: stripeUpdateProduct,
      input: {
        product_id: 'prod_1',
        name: 'New name',
        active: 'unchanged',
      },
    });
    expect(sentBody()).toEqual({ name: 'New name' });

    await runLikeAgent({
      action: stripeUpdateSubscription,
      input: {
        subscription_id: 'sub_1',
        cancel_at_period_end: 'unchanged',
      },
    });
    expect(sentBody()).toEqual({});
  });

  test('No archives a product or price and Yes restores it', async () => {
    await runLikeAgent({
      action: stripeUpdateProduct,
      input: {
        product_id: 'prod_1',
        active: false,
      },
    });
    expect(sentBody()).toEqual({ active: false });

    await runLikeAgent({
      action: stripeUpdatePrice,
      input: { price_id: 'price_1', active: true },
    });
    expect(sentBody()).toEqual({ active: true });
  });

  test('Yes schedules a cancellation and No removes it', async () => {
    await runLikeAgent({
      action: stripeUpdateSubscription,
      input: {
        subscription_id: 'sub_1',
        cancel_at_period_end: true,
      },
    });
    expect(sentBody()).toEqual({ cancel_at_period_end: true });

    await runLikeAgent({
      action: stripeUpdateSubscription,
      input: {
        subscription_id: 'sub_1',
        cancel_at_period_end: false,
      },
    });
    expect(sentBody()).toEqual({ cancel_at_period_end: false });
  });

  test('auto_advance Yes and No are sent on finalize', async () => {
    await runLikeAgent({
      action: stripeFinalizeInvoice,
      input: {
        invoice_id: 'in_1',
        auto_advance: false,
      },
    });
    expect(sentBody()).toEqual({ auto_advance: false });

    await runLikeAgent({
      action: stripeFinalizeInvoice,
      input: {
        invoice_id: 'in_1',
        auto_advance: true,
      },
    });
    expect(sentBody()).toEqual({ auto_advance: true });
  });

  test('an explicit false still creates an inactive product or promotion code', async () => {
    await runLikeAgent({
      action: stripeCreateProductAi,
      input: { name: 'Widget', active: false },
    });
    expect(sentBody()).toEqual({ name: 'Widget', active: false });

    await runLikeAgent({
      action: stripeCreatePromotionCode,
      input: {
        coupon: 'SUMMER',
        active: false,
      },
    });
    expect(sentBody()).toEqual({ coupon: 'SUMMER', active: false });
  });

  test('an explicit final_capture false keeps the rest capturable', async () => {
    await runLikeAgent({
      action: stripeCapturePaymentIntent,
      input: {
        payment_intent_id: 'pi_1',
        final_capture: false,
      },
    });

    expect(sentBody()).toEqual({ final_capture: false });
  });
});

describe('values saved by Stripe 0.9.2 and earlier', () => {
  test('booleans still map to true and false', async () => {
    await runAction({
      action: stripeUpdateProduct,
      propsValue: { product_id: 'prod_1', active: true },
    });
    expect(sentBody()).toEqual({ active: true });

    await runAction({
      action: stripeUpdateSubscription,
      propsValue: {
        subscription_id: 'sub_1',
        cancel_at_period_end: false,
      },
    });
    expect(sentBody()).toEqual({ cancel_at_period_end: false });
  });

  test('mapped text true and false still map to true and false', async () => {
    await runAction({
      action: stripeUpdatePrice,
      propsValue: { price_id: 'price_1', active: 'false' },
    });
    expect(sentBody()).toEqual({ active: false });

    await runAction({
      action: stripeFinalizeInvoice,
      propsValue: { invoice_id: 'in_1', auto_advance: 'true' },
    });
    expect(sentBody()).toEqual({ auto_advance: true });
  });
});

describe('mapped text', () => {
  test('is read without regard to case or spaces', async () => {
    await runAction({
      action: stripeUpdateProduct,
      propsValue: { product_id: 'prod_1', active: 'FALSE' },
    });
    expect(sentBody()).toEqual({ active: false });

    await runAction({
      action: stripeUpdatePrice,
      propsValue: { price_id: 'price_1', active: ' Yes ' },
    });
    expect(sentBody()).toEqual({ active: true });

    await runAction({
      action: stripeUpdateSubscription,
      propsValue: { subscription_id: 'sub_1', cancel_at_period_end: 'No' },
    });
    expect(sentBody()).toEqual({ cancel_at_period_end: false });

    await runAction({
      action: stripeFinalizeInvoice,
      propsValue: { invoice_id: 'in_1', auto_advance: 'Unchanged' },
    });
    expect(sentBody()).toEqual({});
  });

  test('the label Leave unchanged sends nothing for that field', async () => {
    await runAction({
      action: stripeUpdateProduct,
      propsValue: {
        product_id: 'prod_1',
        description: 'New',
        active: 'Leave unchanged',
      },
    });
    expect(sentBody()).toEqual({ description: 'New' });

    await runAction({
      action: stripeUpdateSubscription,
      propsValue: {
        subscription_id: 'sub_1',
        cancel_at_period_end: ' leave unchanged ',
      },
    });
    expect(sentBody()).toEqual({});
  });

  test('empty text or no value sends nothing for that field', async () => {
    await runAction({
      action: stripeUpdateProduct,
      propsValue: { product_id: 'prod_1', name: 'New', active: '' },
    });
    expect(sentBody()).toEqual({ name: 'New' });

    await runAction({
      action: stripeUpdatePrice,
      propsValue: { price_id: 'price_1', nickname: 'Monthly', active: '   ' },
    });
    expect(sentBody()).toEqual({ nickname: 'Monthly' });

    await runAction({
      action: stripeUpdateSubscription,
      propsValue: { subscription_id: 'sub_1', cancel_at_period_end: null },
    });
    expect(sentBody()).toEqual({});

    await runAction({
      action: stripeFinalizeInvoice,
      propsValue: { invoice_id: 'in_1', auto_advance: null },
    });
    expect(sentBody()).toEqual({});
  });

  test('that is not Yes, No or Leave unchanged fails the step before any request', async () => {
    await expect(
      runAction({
        action: stripeUpdateProduct,
        propsValue: { product_id: 'prod_1', active: 'archive' },
      })
    ).rejects.toThrow(
      'Active must be Yes, No or Leave unchanged, got "archive".'
    );

    await expect(
      runAction({
        action: stripeFinalizeInvoice,
        propsValue: { invoice_id: 'in_1', auto_advance: 1 },
      })
    ).rejects.toThrow(
      'Auto Advance must be Yes, No or Leave unchanged, got 1.'
    );

    expect(sendRequest).not.toHaveBeenCalled();
  });
});
