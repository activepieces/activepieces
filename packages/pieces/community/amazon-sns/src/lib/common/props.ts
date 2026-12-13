import { isNil, Property } from '@activepieces/pieces-framework';
import { amazonSnsAuth } from '../auth';
import {
  accountIdFromArn,
  collectPages,
  createSnsClient,
  SNS_LIST_CAP,
  SNS_SEARCH_SCAN_BUDGET,
  topicNameFromArn,
} from './client';
import { isSnsThrottle } from './errors';

function matchesSearch({
  search,
  texts,
}: {
  search: string | undefined;
  texts: string[];
}): boolean {
  const needle = isNil(search) ? '' : search.trim().toLowerCase();
  if (needle === '') {
    return true;
  }
  return texts.some((text) => text.toLowerCase().includes(needle));
}

function parseYesNo({ value, field }: { value: unknown; field: string }): boolean {
  if (isNil(value) || value === false) {
    return false;
  }
  if (value === true) {
    return true;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'yes' || normalized === 'true') {
      return true;
    }
    if (normalized === 'no' || normalized === 'false' || normalized === '') {
      return false;
    }
  }
  throw new Error(`${field} must be Yes or No (true or false), but got "${String(value)}".`);
}

function subscriptionLabel({
  subscription,
}: {
  subscription: { TopicArn?: string; Protocol?: string; Endpoint?: string };
}): string {
  const topicArn = subscription.TopicArn;
  const topic = topicArn ? topicNameFromArn({ arn: topicArn }) : '?';
  const accountId = topicArn ? accountIdFromArn({ arn: topicArn }) : undefined;
  const topicLabel = isNil(accountId) ? topic : `${topic} (${accountId})`;
  return `${topicLabel} → ${subscription.Protocol ?? '?'}: ${subscription.Endpoint ?? '?'}`;
}

function searchEmptyPlaceholder({ search, noun }: { search: string | undefined; noun: string }): string {
  const trimmed = isNil(search) ? '' : search.trim();
  return trimmed === '' ? `No ${noun} found in this region` : `No ${noun} match "${trimmed}"`;
}

function hasSearch({ search }: { search: string | undefined }): boolean {
  return !isNil(search) && search.trim() !== '';
}

function dropdownPlaceholder({
  search,
  noun,
  emptyNoun,
  optionCount,
  truncated,
  scanStopped,
  scanned,
}: {
  search: string | undefined;
  noun: string;
  emptyNoun: string;
  optionCount: number;
  truncated: boolean;
  scanStopped: boolean;
  scanned: number;
}): string | undefined {
  if (scanStopped) {
    return `Searched the first ${scanned} ${noun}; type more of the name to narrow the search, or enter an ARN in custom mode`;
  }
  if (optionCount === 0) {
    return searchEmptyPlaceholder({ search, noun: emptyNoun });
  }
  if (!truncated) {
    return undefined;
  }
  return hasSearch({ search })
    ? `Showing the first ${SNS_LIST_CAP} matches; type more of the name to narrow the list`
    : `Showing the first ${SNS_LIST_CAP} ${noun}; enter an ARN in custom mode for others`;
}

function dropdownError({
  error,
  fallback,
  search,
}: {
  error: unknown;
  fallback: string;
  search: string | undefined;
}) {
  if (isSnsThrottle({ error })) {
    return { disabled: false, options: [], placeholder: THROTTLED_PLACEHOLDER };
  }
  return {
    disabled: !hasSearch({ search }),
    options: [],
    placeholder: error instanceof Error ? error.message : fallback,
  };
}

function topicDropdown<R extends boolean>({
  displayName,
  description,
  required,
}: {
  displayName: string;
  description: string;
  required: R;
}) {
  return Property.Dropdown<string, R, typeof amazonSnsAuth>({
    auth: amazonSnsAuth,
    displayName,
    description,
    required,
    refreshers: [],
    refreshOnSearch: true,
    options: async ({ auth }, { searchValue }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your Amazon SNS account first',
        };
      }
      try {
        const { client, sdk } = await createSnsClient({ auth: auth.props, singleAttempt: true });
        const { items, truncated, scanStopped, scanned } = await collectPages({
          operation: 'list topics',
          noun: 'topics',
          cap: SNS_LIST_CAP,
          onCap: 'truncate',
          scanBudget: hasSearch({ search: searchValue }) ? SNS_SEARCH_SCAN_BUDGET : undefined,
          fetchPage: async (nextToken) => {
            const page = await client.send(new sdk.ListTopicsCommand({ NextToken: nextToken }));
            const matching = [];
            for (const topic of page.Topics ?? []) {
              if (topic.TopicArn) {
                const label = topicNameFromArn({ arn: topic.TopicArn });
                if (matchesSearch({ search: searchValue, texts: [label, topic.TopicArn] })) {
                  matching.push({ label, value: topic.TopicArn });
                }
              }
            }
            return { items: matching, nextToken: page.NextToken, scanned: (page.Topics ?? []).length };
          },
        });
        return {
          disabled: false,
          options: items,
          placeholder: dropdownPlaceholder({
            search: searchValue,
            noun: 'topics',
            emptyNoun: 'topics',
            optionCount: items.length,
            truncated,
            scanStopped,
            scanned,
          }),
        };
      } catch (e) {
        return dropdownError({ error: e, fallback: 'Could not load topics', search: searchValue });
      }
    },
  });
}

function subscriptionDropdown({ description }: { description: string }) {
  return Property.Dropdown<string, true, typeof amazonSnsAuth>({
    auth: amazonSnsAuth,
    displayName: 'Subscription',
    description,
    required: true,
    refreshers: [],
    refreshOnSearch: true,
    options: async ({ auth }, { searchValue }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your Amazon SNS account first',
        };
      }
      try {
        const { client, sdk } = await createSnsClient({ auth: auth.props, singleAttempt: true });
        const searching = hasSearch({ search: searchValue });
        const { items, truncated, scanStopped, scanned } = await collectPages({
          operation: 'list subscriptions',
          noun: 'subscriptions',
          cap: SNS_LIST_CAP,
          onCap: 'truncate',
          capCounts: searching ? 'items' : 'scanned',
          scanBudget: searching ? SNS_SEARCH_SCAN_BUDGET : undefined,
          fetchPage: async (nextToken) => {
            const page = await client.send(
              new sdk.ListSubscriptionsCommand({ NextToken: nextToken })
            );
            const matching = [];
            for (const sub of page.Subscriptions ?? []) {
              if (sub.SubscriptionArn && sub.SubscriptionArn.startsWith('arn:')) {
                const label = subscriptionLabel({ subscription: sub });
                if (
                  matchesSearch({
                    search: searchValue,
                    texts: [label, sub.SubscriptionArn, sub.TopicArn ?? ''],
                  })
                ) {
                  matching.push({ label, value: sub.SubscriptionArn });
                }
              }
            }
            return { items: matching, nextToken: page.NextToken, scanned: (page.Subscriptions ?? []).length };
          },
        });
        return {
          disabled: false,
          options: items,
          placeholder: dropdownPlaceholder({
            search: searchValue,
            noun: 'subscriptions',
            emptyNoun: 'confirmed subscriptions',
            optionCount: items.length,
            truncated,
            scanStopped,
            scanned,
          }),
        };
      } catch (e) {
        return dropdownError({ error: e, fallback: 'Could not load subscriptions', search: searchValue });
      }
    },
  });
}

const THROTTLED_PLACEHOLDER = 'Amazon SNS is limiting requests. Pause typing, then search again.';

const yesNoOptions = {
  options: [
    { label: 'Yes', value: 'yes' },
    { label: 'No', value: 'no' },
  ],
};

export { topicDropdown, subscriptionDropdown, yesNoOptions, parseYesNo, matchesSearch, subscriptionLabel };
