import { describe, expect, it } from 'vitest';
import { sarjWebhook } from './webhook';

const secret = 'example-receiver-secret';
const event = {
  event_type: 'call.ended',
  event_id: 'event-1',
  call_id: 'call-1',
  occurred_at: '2026-12-28T12:00:00Z',
  data: { status: 'completed', caller_gender: 'female' },
};

describe('Sarj Call Ended webhook', () => {
  it('keeps the call outcome and stable event ID from authorized deliveries', () => {
    const delivery = { authorization: 'Bearer ' + secret, secret, body: event };
    const result = sarjWebhook.callEndedEvents(delivery);
    expect(result).toEqual([{ ...event, data: { status: 'completed' } }]);
    expect(sarjWebhook.callEndedEvents(delivery)).toEqual(result);
  });

  it('ignores missing, invalid, and unconfigured credentials', () => {
    expect(sarjWebhook.callEndedEvents({ authorization: undefined, secret, body: event })).toEqual([]);
    expect(sarjWebhook.callEndedEvents({ authorization: 'Bearer wrong', secret, body: event })).toEqual([]);
    expect(sarjWebhook.callEndedEvents({ authorization: 'Bearer ' + secret, secret: undefined, body: event })).toEqual([]);
  });

  it('ignores unrelated events and invalid call data', () => {
    const authorization = 'Bearer ' + secret;
    expect(sarjWebhook.callEndedEvents({
      authorization, secret, body: { ...event, event_type: 'call.report_generated' },
    })).toEqual([]);
    expect(sarjWebhook.callEndedEvents({ authorization, secret, body: { ...event, data: null } })).toEqual([]);
  });
});
