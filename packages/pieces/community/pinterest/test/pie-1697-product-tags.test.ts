import { afterEach, describe, expect, test, vi } from 'vitest';
import { createPin } from '../src/lib/actions/create-pin';
import { pinInput } from './pin-input';
import { PinterestReply, pinterestTest } from './pinterest-test-helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('PIE-1697 Create Pin with product tags', () => {
  test('adds the tags in a second request for the same ad account', async () => {
    const calls = mock({ body: { product_tags: [{ pin_id: '5' }, { pin_id: '6' }] } });
    const pin = await run({ product_tags: ['5', '6'], ad_account_id: '77' });

    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/pins', query: { ad_account_id: '77' } });
    expect(calls[0].body).not.toHaveProperty('product_tags');
    expect(calls[1]).toEqual({
      method: 'POST',
      path: '/pins/9/product_tags',
      query: { ad_account_id: '77' },
      body: { product_tags: [{ pin_id: '5' }, { pin_id: '6' }] },
    });
    expect(pin).toEqual({ id: '9', title: 'Summer salad', product_tags: [{ pin_id: '5' }, { pin_id: '6' }] });
  });

  test('sends a Pin picked twice only once', async () => {
    const calls = mock({ body: { product_tags: [{ pin_id: '5' }] } });
    await run({ product_tags: ['5', ' 5 ', '6', '5'] });
    expect(calls[1].body).toEqual({ product_tags: [{ pin_id: '5' }, { pin_id: '6' }] });
  });

  test('24 tags pass, and 25 fail before the Pin is created', async () => {
    const calls = mock({ body: { product_tags: [] } });
    await run({ product_tags: ids(24) });
    expect(calls).toHaveLength(2);
    await expect(run({ product_tags: ids(25) })).rejects.toThrow(/up to 24 Pins, but 25 were given/);
    expect(calls).toHaveLength(2);
  });

  test('25 entries with a duplicate are 24 tags', async () => {
    const calls = mock({ body: { product_tags: [] } });
    await run({ product_tags: [...ids(24), '1'] });
    expect(calls).toHaveLength(2);
  });

  test('something that is not a Pin ID fails before the Pin is created', async () => {
    const calls = mock({ body: { product_tags: [] } });
    await expect(run({ product_tags: ['https://pin.it/x'] })).rejects.toThrow(/numeric Pin IDs/);
    expect(calls).toEqual([]);
  });

  test.each([undefined, []])('without tags (%j) there is one request and the Pin comes back unchanged', async (product_tags) => {
    const calls = mock({ body: {} });
    expect(await run({ product_tags })).toEqual({ id: '9', title: 'Summer salad' });
    expect(calls).toHaveLength(1);
  });

  test('refused tags delete the new Pin and say why they were refused', async () => {
    const calls = mock({
      status: 400,
      body: {
        code: 1,
        message: 'Ineligible product tags.',
        details: { product_tags: [{ pin_id: '5', error_message: 'PIN_IS_PRIVATE' }] },
      },
    });
    await expect(run({ product_tags: ['5'], ad_account_id: '77' })).rejects.toThrow(
      /^The product tags could not be added, so the new Pin was deleted: Bad Request: Ineligible product tags\. \(5: PIN_IS_PRIVATE\)\.$/
    );
    expect(calls).toHaveLength(3);
    expect(calls[2]).toMatchObject({ method: 'DELETE', path: '/pins/9', query: { ad_account_id: '77' } });
  });

  test('four tries with refused tags leave no Pin behind', async () => {
    const pins = new Set<string>();
    let created = 0;
    pinterestTest.mockPinterest(({ method, path }) => {
      if (method === 'POST' && path === '/pins') {
        created += 1;
        pins.add(String(created));
        return { body: { id: String(created) } };
      }
      if (method === 'DELETE') {
        pins.delete(path.replace('/pins/', ''));
        return { body: {} };
      }
      return { status: 400, body: { code: 1, message: 'Ineligible product tags.' } };
    });
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(run({ product_tags: ['5'] })).rejects.toThrow(/the new Pin was deleted/);
    }
    expect(created).toBe(4);
    expect([...pins]).toEqual([]);
  });

  test('a Pin that cannot be deleted is named, with both reasons', async () => {
    pinterestTest.mockPinterest(({ method, path }) => {
      if (method === 'DELETE') {
        return { status: 500, body: { code: 1, message: 'Try later.' } };
      }
      return path === '/pins' ? { body: { id: '9' } } : { status: 400, body: { code: 1, message: 'Ineligible product tags.' } };
    });
    await expect(run({ product_tags: ['5'] })).rejects.toThrow(
      /^Pin 9 was created, but the product tags could not be added: .*Ineligible product tags\. The Pin could not be deleted either: .*Try later\. Running the step again creates another Pin\.$/
    );
  });

  test('Pin IDs in one text with commas are separate tags', async () => {
    const calls = mock({ body: { product_tags: [] } });
    await run({ product_tags: ['5, 6'] });
    expect(calls[1].body).toEqual({ product_tags: [{ pin_id: '5' }, { pin_id: '6' }] });
  });

  test('no tagging access does not send the user to a new connection', async () => {
    mock({ status: 403, body: { code: 29, message: 'No access.' } });
    const failed = run({ product_tags: ['5'] });
    await expect(failed).rejects.toThrow(/the new Pin was deleted: .*No access\.$/);
    await expect(failed).rejects.not.toThrow(/new Pinterest connection/);
  });

  test('a refused Pin sends no tags', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ status: 400, body: { code: 1, message: 'Bad board.' } }));
    await expect(run({ product_tags: ['5'] })).rejects.toThrow('Bad Request: Bad board.');
    expect(calls).toHaveLength(1);
  });
});

function mock(tagReply: PinterestReply) {
  return pinterestTest.mockPinterest(({ method, path }) => {
    if (method === 'DELETE') {
      return { body: {} };
    }
    return path === '/pins' ? { body: { id: '9', title: 'Summer salad' } } : tagReply;
  });
}

function run(input: { product_tags: string[] | undefined; ad_account_id?: string }) {
  return createPin.run(pinterestTest.actionContext({ action: createPin, propsValue: { ...pinInput, ...input } }));
}

function ids(count: number): string[] {
  return Array.from({ length: count }, (_, index) => String(index + 1));
}
