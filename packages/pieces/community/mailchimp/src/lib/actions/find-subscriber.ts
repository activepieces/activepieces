import { mailchimpOutputSchemas } from '../common/output-schemas';
import { createAction, Property } from '@activepieces/pieces-framework';
import { mailchimpAuth } from '../..';
import { mailchimpCommon } from '../common';
import { HttpMethod } from '@activepieces/pieces-common';
import { mailchimpApi } from '../common/client';

export const findSubscriber = createAction({
  auth: mailchimpAuth,
  name: 'find_subscriber',
  classification: 'READ',
  displayName: 'Find Subscriber',
  description: 'Look up a subscriber by email address in one audience or in all audiences',
  audience: 'human',
  aiMetadata: { description: 'Looks up a subscriber by exact email, returning merge fields, interests, and activity data: when an audience (list) is specified it checks that one list, and when left empty it searches every list in the account. Use to find a contact and inspect their profile or status. Requires the email; read-only and idempotent.', idempotent: true },
  outputSchema: mailchimpOutputSchemas['findSubscriber'],
  propertyGroups: [
    {
      key: 'subscriber',
      display: 'section',
      label: 'Subscriber',
      icon: 'user',
      props: ['list_id', 'email'],
    },
    {
      key: 'fields',
      display: 'section',
      label: 'Fields to Return',
      icon: 'sliders',
      props: ['include_fields', 'exclude_fields'],
    },
  ],
  props: {
    list_id: mailchimpCommon.mailChimpOptionalListIdDropdown,
    email: Property.ShortText({
      displayName: 'Email Address',
      placeholder: 'jane@example.com',
      required: true,
    }),
    include_fields: Property.Array({
      displayName: 'Include Fields',
      description: 'One field per row, in dot notation. Empty returns every field.',
      required: false,
    }),
    exclude_fields: Property.Array({
      displayName: 'Exclude Fields',
      description: 'One field per row, in dot notation.',
      required: false,
    }),
  },
  async run(context) {
    const searchEmail = mailchimpApi.requireText({ value: context.propsValue.email, label: 'Email Address' });
    const listId = mailchimpApi.optionalText(context.propsValue.list_id);
    const fields = mailchimpApi.toStringList(context.propsValue.include_fields);
    const excludeFields = mailchimpApi.toStringList(context.propsValue.exclude_fields);
    const queryParams = {
      fields: fields.length > 0 ? fields.join(',') : undefined,
      exclude_fields: excludeFields.length > 0 ? excludeFields.join(',') : undefined,
    };
    const client = mailchimpApi.createClient({ accessToken: context.auth.access_token });
    const subscriberHash = mailchimpCommon.getMD5EmailHash(searchEmail.trim());

    const fetchMember = (id: string) =>
      client.requestOrNotFound<SubscriberRecord>({
        method: HttpMethod.GET,
        path: `/lists/${encodeURIComponent(id)}/members/${subscriberHash}`,
        queryParams,
        operation: 'find subscriber',
      });

    if (listId !== undefined) {
      const subscriber = await fetchMember(listId);
      if (subscriber === null) {
        await client.request<unknown>({
          method: HttpMethod.GET,
          path: `/lists/${encodeURIComponent(listId)}`,
          queryParams: { fields: 'id' },
          operation: 'find subscriber (audience lookup)',
        });
        return notFound({ searchEmail, scope: `List: ${listId}`, summaryScope: `Limited to list: ${listId}`, listsSearched: 1 });
      }
      const record = toRecord({ subscriber, listName: null });
      return found({ searchEmail, scope: `List: ${listId}`, summaryScope: `Limited to list: ${listId}`, records: [record], listsSearched: 1 });
    }

    const lists = await client.listAll<{ id: string; name: string }>({
      path: '/lists',
      itemsKey: 'lists',
      queryParams: { fields: 'lists.id,lists.name,total_items' },
      operation: 'find subscriber (list audiences)',
    });
    const outcomes: ListOutcome[] = [];
    for (let index = 0; index < lists.length; index += CONCURRENCY) {
      const batch = lists.slice(index, index + CONCURRENCY);
      outcomes.push(...(await Promise.all(batch.map((list) => checkList({ list, fetchMember })))));
    }
    const records = outcomes.flatMap((outcome) => (outcome.kind === 'found' ? [outcome.record] : []));
    const searchErrors = outcomes.flatMap((outcome) => (outcome.kind === 'error' ? [outcome.searchError] : []));
    const firstFailure = outcomes.find((outcome) => outcome.kind === 'error');
    if (lists.length > 0 && searchErrors.length === lists.length && firstFailure?.kind === 'error') {
      throw firstFailure.cause;
    }
    if (records.length === 0) {
      return notFound({ searchEmail, scope: 'All Lists', summaryScope: 'Searched across all lists', listsSearched: lists.length, searchErrors });
    }
    return found({ searchEmail, scope: 'All Lists', summaryScope: 'Searched across all lists', records, listsSearched: lists.length, searchErrors });
  },
});

async function checkList({
  list,
  fetchMember,
}: {
  list: { id: string; name: string };
  fetchMember: (id: string) => Promise<SubscriberRecord | null>;
}): Promise<ListOutcome> {
  try {
    const subscriber = await fetchMember(list.id);
    return subscriber === null ? { kind: 'missing' } : { kind: 'found', record: toRecord({ subscriber, listName: list.name }) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: 'error', cause: error, searchError: { list_id: list.id, list_name: list.name, error: `Failed to check list: ${message}` } };
  }
}

function legacyDate(value: string | undefined): string {
  if (!value) {
    return 'N/A';
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? 'N/A' : new Date(time).toLocaleDateString();
}

function toRecord({ subscriber, listName }: { subscriber: SubscriberRecord; listName: string | null }): SubscriberOutput {
  return { ...subscriber, list_name: listName };
}

function mergeText({ record, key }: { record: SubscriberOutput; key: string }): string | null {
  const value = record.merge_fields?.[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function toIso(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function found({
  searchEmail,
  scope,
  summaryScope,
  records,
  listsSearched,
  searchErrors = [],
}: {
  searchEmail: string;
  scope: string;
  summaryScope: string;
  records: SubscriberOutput[];
  listsSearched: number;
  searchErrors?: SearchError[];
}) {
  const primary = records[0];
  const firstName = mergeText({ record: primary, key: 'FNAME' });
  const lastName = mergeText({ record: primary, key: 'LNAME' });
  const fullName = [firstName, lastName].filter((part) => part !== null).join(' ');
  return {
    success: true,
    found: true,
    match_type: 'exact',
    search_query: searchEmail,
    search_scope: scope,
    total_matches: records.length,
    subscribers: records,
    primary_subscriber: {
      id: primary.id,
      email_address: primary.email_address,
      status: primary.status,
      list_id: primary.list_id,
      ...(primary.list_name !== null ? { list_name: primary.list_name } : {}),
      full_name: fullName.length > 0 ? fullName : 'N/A',
      company: mergeText({ record: primary, key: 'COMPANY' }) ?? 'N/A',
      phone: mergeText({ record: primary, key: 'PHONE' }) ?? 'N/A',
      member_since: legacyDate(primary.timestamp_signup),
      last_activity: legacyDate(primary.last_changed),
      member_since_iso: toIso(primary.timestamp_signup),
      last_activity_iso: toIso(primary.last_changed),
      member_rating: primary.member_rating || 0,
      vip_status: primary.vip ? 'VIP' : 'Standard',
      email_type: primary.email_type || 'html',
      language: primary.language || 'en',
    },
    search_summary: {
      query: searchEmail,
      scope: summaryScope,
      exact_matches: records.length,
      partial_matches: 0,
      total_results: records.length,
      lists_searched: listsSearched,
      ...(searchErrors.length > 0 ? { search_errors: searchErrors } : {}),
    },
  };
}

function notFound({
  searchEmail,
  scope,
  summaryScope,
  listsSearched,
  searchErrors = [],
}: {
  searchEmail: string;
  scope: string;
  summaryScope: string;
  listsSearched: number;
  searchErrors?: SearchError[];
}) {
  const notFoundMessage = scope === 'All Lists'
    ? `No subscribers found matching the email: ${searchEmail}`
    : `Subscriber with email "${searchEmail}" not found in the specified list`;
  return {
    success: true,
    found: false,
    match_type: 'none',
    search_query: searchEmail,
    search_scope: scope,
    total_matches: 0,
    subscribers: [],
    message: notFoundMessage,
    search_summary: {
      query: searchEmail,
      scope: summaryScope,
      exact_matches: 0,
      partial_matches: 0,
      total_results: 0,
      lists_searched: listsSearched,
      suggestions: scope === 'All Lists' ? [...NOT_FOUND_SUGGESTIONS, ...ALL_LISTS_SUGGESTIONS] : [...NOT_FOUND_SUGGESTIONS, ONE_LIST_SUGGESTION],
      ...(searchErrors.length > 0 ? { search_errors: searchErrors } : {}),
    },
  };
}

const CONCURRENCY = 5;

const NOT_FOUND_SUGGESTIONS = [
  'Verify the email address is spelled correctly',
  'Check if the subscriber exists in a different list',
  'Ensure the subscriber has not been unsubscribed or deleted',
];

const ONE_LIST_SUGGESTION = 'Try searching without specifying a list ID to search across all lists';

const ALL_LISTS_SUGGESTIONS = [
  'Consider checking if the email was entered with different capitalization',
  'Verify the subscriber is not in an archived or deleted list',
];

type SubscriberRecord = {
  id: string;
  email_address: string;
  status: string;
  list_id: string;
  email_type?: string;
  merge_fields?: Record<string, unknown>;
  timestamp_signup?: string;
  last_changed?: string;
  member_rating?: number;
  vip?: boolean;
  language?: string;
};

type SubscriberOutput = SubscriberRecord & { list_name: string | null };

type SearchError = { list_id: string; list_name: string; error: string };

type ListOutcome =
  | { kind: 'found'; record: SubscriberOutput }
  | { kind: 'missing' }
  | { kind: 'error'; cause: unknown; searchError: SearchError };
