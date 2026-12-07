/// <reference types="vitest/globals" />

import { stripe } from '../src/index';

test('the piece registers the agent actions this version changes', () => {
  expect(Object.keys(stripe.actions())).toEqual(
    expect.arrayContaining([
      'update_product',
      'update_price',
      'update_subscription',
      'finalize_invoice',
      'create_product_ai',
      'create_promotion_code',
      'capture_payment_intent',
    ])
  );
});
