/// <reference types="vitest/globals" />

import { AppConnectionType } from '@activepieces/pieces-framework';

const instancesMock = vi.fn();

vi.mock('@googleapis/calendar', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@googleapis/calendar')>();
  return { ...actual, calendar: () => ({ events: { instances: instancesMock } }) };
});

import { listRecurringEventInstances } from '../src/lib/actions/list-recurring-event-instances';

afterEach(() => instancesMock.mockReset());

describe('PIE-1318 List Recurring Event Instances page token', () => {
  it('passes page_token to the API and returns the next token', async () => {
    instancesMock.mockResolvedValue({ data: { items: [{ id: 's_2' }], nextPageToken: 'p3' } });
    const out = await listRecurringEventInstances.run(context({ calendar_id: 'primary', event_id: 'series1', page_token: ' p2 ' }));
    expect(instancesMock.mock.calls[0][0].pageToken).toBe('p2');
    expect(out.nextPageToken).toBe('p3');
  });

  it('omits the token on the first page', async () => {
    instancesMock.mockResolvedValue({ data: { items: [] } });
    await listRecurringEventInstances.run(context({ calendar_id: 'primary', event_id: 'series1' }));
    expect(instancesMock.mock.calls[0][0].pageToken).toBeUndefined();
  });

  it('exposes the page_token prop', () => {
    expect(Object.keys(listRecurringEventInstances.props)).toContain('page_token');
  });
});

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
