import { createHmac } from 'crypto';

function sign({ timestamp, secret }: { timestamp: string; secret: string }): string {
  const key = `${timestamp}\n${secret}`;
  return createHmac('sha256', key).update('').digest('base64');
}

function buildSignedBody<T extends Record<string, unknown>>({
  body,
  secret,
}: {
  body: T;
  secret: string | undefined;
}): T | (T & { timestamp: string; sign: string }) {
  if (!secret) {
    return body;
  }
  const timestamp = Math.floor(Date.now() / 1000).toString();
  return {
    ...body,
    timestamp,
    sign: sign({ timestamp, secret }),
  };
}

export const feishuLarkCommons = {
  sign,
  buildSignedBody,
};
