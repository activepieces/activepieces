import { isNil } from '@activepieces/pieces-framework';
import type * as SnsSdk from '@aws-sdk/client-sns';
import { mapSnsError } from './errors';

function isLocalHost({ value }: { value: string }): boolean {
  const authority = value.split('/')[0].toLowerCase();
  const host = authority.startsWith('[')
    ? authority.slice(1, authority.indexOf(']'))
    : authority === '::1'
      ? authority
      : authority.split(':')[0];
  return (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
  );
}

function addScheme({ value }: { value: string }): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    return value;
  }
  if (!isLocalHost({ value })) {
    return `https://${value}`;
  }
  return value === '::1' ? 'http://[::1]' : `http://${value}`;
}

function normalizeEndpoint({ value }: { value: string | undefined }): string | undefined {
  const trimmed = isNil(value) ? '' : value.trim();
  if (trimmed === '') {
    return undefined;
  }
  const withScheme = addScheme({ value: trimmed });
  try {
    new URL(withScheme);
  } catch {
    throw new Error('Endpoint must be a URL such as https://sns.us-east-1.amazonaws.com');
  }
  return withScheme;
}

async function createSnsClient({
  auth,
  singleAttempt,
}: {
  auth: SnsAuthProps;
  singleAttempt: boolean;
}): Promise<{ client: SnsSdk.SNSClient; sdk: typeof SnsSdk }> {
  const endpoint = normalizeEndpoint({ value: auth.endpoint });
  const sdk = await import('@aws-sdk/client-sns');
  const client = new sdk.SNSClient({
    credentials: {
      accessKeyId: auth.accessKeyId.trim(),
      secretAccessKey: auth.secretAccessKey.trim(),
    },
    region: auth.region,
    endpoint,
    ...(singleAttempt ? { maxAttempts: 1 } : {}),
    requestHandler: {
      requestTimeout: SNS_REQUEST_TIMEOUT_MS,
      connectionTimeout: SNS_CONNECTION_TIMEOUT_MS,
      throwOnRequestTimeout: true,
    },
  });
  return { client, sdk };
}

async function callSns<T>({
  operation,
  write,
  timeoutAdvice,
  call,
}: {
  operation: string;
  write: boolean;
  timeoutAdvice?: string;
  call: () => Promise<T>;
}): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw mapSnsError({ operation, write, timeoutAdvice, error });
  }
}

function hasMore({ nextToken }: { nextToken: string | undefined }): boolean {
  return !isNil(nextToken) && nextToken !== '';
}

async function collectPages<T>({
  operation,
  noun,
  fetchPage,
  cap,
  onCap,
  capAdvice,
  capMessage,
  capCounts = 'items',
  scanBudget,
}: {
  operation: string;
  noun: string;
  fetchPage: (nextToken: string | undefined) => Promise<SnsPage<T>>;
  cap: number;
  onCap: 'throw' | 'truncate';
  capAdvice?: string;
  capMessage?: string;
  capCounts?: 'items' | 'scanned';
  scanBudget?: SnsScanBudget;
}): Promise<SnsCollected<T>> {
  const items: T[] = [];
  const maxPages = cap + SNS_EXTRA_PAGES;
  const now = scanBudget?.now ?? Date.now;
  const startedAt = now();
  let nextToken: string | undefined = undefined;
  let pages = 0;
  let scanned = 0;
  do {
    if (
      !isNil(scanBudget) &&
      pages > 0 &&
      (pages >= scanBudget.maxPages || now() - startedAt >= scanBudget.maxMs)
    ) {
      return { items, truncated: false, scanStopped: true, scanned };
    }
    const previousToken: string | undefined = nextToken;
    const page: SnsPage<T> = await callSns({
      operation,
      write: false,
      call: () => fetchPage(previousToken),
    });
    pages++;
    scanned += page.scanned ?? page.items.length;
    for (const item of page.items) {
      items.push(item);
    }
    nextToken = page.nextToken;
    const counted = capCounts === 'scanned' ? scanned : items.length;
    if (counted >= cap && hasMore({ nextToken })) {
      if (onCap === 'throw') {
        throw new Error(
          capMessage ??
            `Amazon SNS ${operation} found more than ${cap} ${noun}. This action returns at most ${cap}; ${capAdvice ?? `clean up unused ${noun}`}.`
        );
      }
      return { items: items.slice(0, cap), truncated: true, scanStopped: false, scanned };
    }
    if (hasMore({ nextToken }) && page.items.length === 0 && nextToken === previousToken) {
      throw new Error(
        `Amazon SNS ${operation} stopped: the service returned an empty page with the same page token again, so the list would never end.`
      );
    }
    if (hasMore({ nextToken }) && pages >= maxPages) {
      throw new Error(
        `Amazon SNS ${operation} stopped after ${maxPages} pages: the service kept returning more pages without reaching the end of the ${noun}.`
      );
    }
  } while (hasMore({ nextToken }));
  return { items, truncated: false, scanStopped: false, scanned };
}

function requireSubscriptionArn({ value }: { value: string | null | undefined }): string {
  const trimmed = isNil(value) ? '' : String(value).trim();
  if (trimmed === '') {
    throw new Error(
      'Subscription ARN is empty. Pick a subscription or map the ARN of a confirmed subscription (List Subscriptions returns null for pending or deleted ones).'
    );
  }
  return trimmed;
}

function requireTopicArn({ value }: { value: string | null | undefined }): string {
  const trimmed = isNil(value) ? '' : String(value).trim();
  if (trimmed === '') {
    throw new Error(
      'Topic ARN is empty. Pick a topic or map a topic ARN (Create Topic and List Subscriptions return null when there is none).'
    );
  }
  return trimmed;
}

function topicNameFromArn({ arn }: { arn: string }): string {
  const parts = arn.split(':');
  return parts[parts.length - 1] ?? arn;
}

function accountIdFromArn({ arn }: { arn: string }): string | undefined {
  const accountId = arn.split(':')[4];
  return isNil(accountId) || accountId === '' ? undefined : accountId;
}

const SNS_LIST_CAP = 1000;

const SNS_EXTRA_PAGES = 50;

const SNS_REQUEST_TIMEOUT_MS = 30000;

const SNS_SEARCH_SCAN_BUDGET = { maxPages: 20, maxMs: 25000 };

const SNS_CONNECTION_TIMEOUT_MS = 10000;

type SnsPage<T> = { items: T[]; nextToken: string | undefined; scanned?: number };

type SnsScanBudget = { maxPages: number; maxMs: number; now?: () => number };

type SnsCollected<T> = { items: T[]; truncated: boolean; scanStopped: boolean; scanned: number };

export type SnsAuthProps = {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  endpoint?: string | undefined;
};

export {
  createSnsClient,
  normalizeEndpoint,
  callSns,
  collectPages,
  requireSubscriptionArn,
  requireTopicArn,
  topicNameFromArn,
  accountIdFromArn,
  SNS_LIST_CAP,
  SNS_SEARCH_SCAN_BUDGET,
};
