import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMock = vi.hoisted(() => vi.fn());

vi.mock('monday-sdk-js', () => ({
  default: () => ({
    setToken: vi.fn(),
    setApiVersion: vi.fn(),
    api: apiMock,
  }),
}));

import { getAccountAction } from '../src/lib/actions/ai/users/get-account';

function runGetAccount() {
  return getAccountAction.run(Object.assign(Object.create(null), { auth: { secret_text: 'token' }, propsValue: {} }));
}

function accountResponse({ products }: { products: { id: string; kind: string | null; tier: string | null }[] | null }) {
  return { data: { account: { id: '1', name: 'Acme', slug: 'acme', tier: 'pro', plan: null, products } } };
}

describe('Get Account', () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  it('returns each product with the ID that the workspace actions take', async () => {
    apiMock.mockResolvedValue(
      accountResponse({
        products: [
          { id: '9001', kind: 'core', tier: 'pro' },
          { id: '9002', kind: 'crm', tier: null },
        ],
      }),
    );

    const output = await runGetAccount();

    expect(output.products).toEqual([
      { id: '9001', kind: 'core', tier: 'pro' },
      { id: '9002', kind: 'crm', tier: null },
    ]);
  });

  it('returns an empty product list when monday.com sends none', async () => {
    apiMock.mockResolvedValue(accountResponse({ products: null }));

    const output = await runGetAccount();

    expect(output.products).toEqual([]);
  });
});
