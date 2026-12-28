import { timingSafeEqual } from 'node:crypto';

function acceptsAuthorization({
  authorization,
  secret,
}: {
  authorization: unknown;
  secret: string | undefined;
}): boolean {
  const credential = secret?.trim();
  if (!credential || typeof authorization !== 'string') {
    return false;
  }

  const expected = Buffer.from('Bearer ' + credential);
  const received = Buffer.from(authorization);

  return received.length === expected.length && timingSafeEqual(received, expected);
}

function callEndedEvents({
  authorization,
  secret,
  body,
}: {
  authorization: unknown;
  secret: string | undefined;
  body: unknown;
}): CallEndedEvent[] {
  if (
    !acceptsAuthorization({ authorization, secret }) ||
    typeof body !== 'object' ||
    body === null ||
    !('event_type' in body) ||
    body.event_type !== 'call.ended' ||
    !('event_id' in body) ||
    typeof body.event_id !== 'string' ||
    !body.event_id ||
    !('call_id' in body) ||
    typeof body.call_id !== 'string' ||
    !body.call_id ||
    !('occurred_at' in body) ||
    typeof body.occurred_at !== 'string' ||
    !('data' in body) ||
    typeof body.data !== 'object' ||
    body.data === null ||
    !('status' in body.data) ||
    typeof body.data.status !== 'string'
  ) {
    return [];
  }

  return [{
    event_type: 'call.ended',
    event_id: body.event_id,
    call_id: body.call_id,
    occurred_at: body.occurred_at,
    data: { status: body.data.status },
  }];
}

type CallEndedEvent = {
  event_type: 'call.ended';
  event_id: string;
  call_id: string;
  occurred_at: string;
  data: { status: string };
};

export const sarjWebhook = { callEndedEvents };
