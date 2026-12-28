import { httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { archiveBitlinkAction } from '../src/lib/actions/archive-bitlink';
import { aiUpdateBitlinkAction } from '../src/lib/actions/ai/ai-update-bitlink';
import { createQrCodeAction } from '../src/lib/actions/create-qr-code';
import { updateBitlinkAction } from '../src/lib/actions/update-bitlink';
import { bitlinkDropdown } from '../src/lib/common/props';

const AUTH = { props: { accessToken: 'tok' } };

function mockBitly({ body = {} }: { body?: unknown } = {}) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}

function run({ action, propsValue }: { action: { run: unknown }; propsValue: Record<string, unknown> }): Promise<unknown> {
  if (typeof action.run !== 'function') {
    throw new Error('not an action');
  }
  return Promise.resolve(Reflect.apply(action.run, action, [{ auth: AUTH, propsValue }]));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each([
  { name: 'Update Bitlink', action: updateBitlinkAction },
  { name: 'Update Bitlink for agents', action: aiUpdateBitlinkAction },
])('$name, Archived', ({ action }) => {
  it.each([
    { archived: false, sent: { title: 'T' } },
    { archived: true, sent: { title: 'T', archived: true } },
    { archived: 'no', sent: { title: 'T', archived: false } },
    { archived: null, sent: { title: 'T' } },
    { archived: ' ', sent: { title: 'T' } },
    { archived: 'false', sent: { title: 'T', archived: false } },
    { archived: 'False', sent: { title: 'T', archived: false } },
    { archived: 'YES', sent: { title: 'T', archived: true } },
  ])('$archived sends $sent', async ({ archived, sent }) => {
    const spy = mockBitly();
    await run({ action, propsValue: { bitlink: 'bit.ly/a', bitlink_id: 'bit.ly/a', title: 'T', archived } });
    expect(spy.mock.calls[0][0].body).toEqual(sent);
  });
});

it('Create QR Code sends a Long URL without a scheme to Bitly as typed', async () => {
  const spy = mockBitly();
  await run({ action: createQrCodeAction, propsValue: { group_guid: 'Bg1', destination: { long_url: 'example.com/page' } } });
  expect(spy.mock.calls[0][0].body).toMatchObject({ destination: { long_url: 'example.com/page' } });
});

it('the Bitlink list shows Untitled for a link without a title', async () => {
  mockBitly({ body: { links: [{ id: 'bit.ly/a', title: '' }] } });
  const state = await Reflect.apply(bitlinkDropdown.options, undefined, [{ auth: AUTH, group_guid: 'Bg1' }, {}]);
  expect(state).toMatchObject({ options: [{ label: 'Untitled (bit.ly/a)', value: 'bit.ly/a' }] });
});

it('no archive text promises that the short link stops working', () => {
  const texts = [archiveBitlinkAction, aiUpdateBitlinkAction].flatMap((action) => [action.description, action.aiMetadata?.description ?? '']);
  expect(texts.filter((text) => /stops? redirect/i.test(text))).toEqual([]);
});
