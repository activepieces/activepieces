import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi } from '../common/client';
import { enchargeProps } from '../common/props';

export const findPeopleInSegmentAction = createAction({
  auth: enchargeAuth,
  name: 'find_people_in_segment',
  displayName: 'Find People in Segment',
  description: 'List the people who are in a segment right now',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the people currently in one Encharge segment, one row per person with their fields, up to 1000 people, optionally sorted by a person field. To look up a single known person, use Get Person.',
    idempotent: true,
  },
  props: {
    segmentId: enchargeProps.segment(),
    limit: Property.Number({
      displayName: 'Maximum People',
      description: 'How many people to return at most, up to 1000.',
      required: false,
      defaultValue: 100,
    }),
    sortField: enchargeProps.sortField(),
    order: Property.StaticDropdown({
      displayName: 'Sort Order',
      description: 'Used together with Sort By.',
      required: false,
      options: {
        options: [
          { label: 'Ascending (A to Z, oldest first)', value: 'asc' },
          { label: 'Descending (Z to A, newest first)', value: 'desc' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const segmentId = enchargeApi.text(propsValue.segmentId);
    if (segmentId === undefined) {
      throw new Error('Segment is required.');
    }
    const sort = enchargeApi.text(propsValue.sortField);
    const wanted = Math.min(Math.max(Math.trunc(propsValue.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
    const people: Record<string, unknown>[] = [];
    while (people.length < wanted) {
      const size = Math.min(PAGE_SIZE, wanted - people.length);
      const body = await enchargeApi.call({
        apiKey: auth.props.apiKey,
        method: HttpMethod.GET,
        path: `/segments/${encodeURIComponent(segmentId)}/people`,
        query: {
          limit: String(size),
          offset: String(people.length),
          ...(sort === undefined ? {} : { sort }),
          ...(propsValue.order ? { order: propsValue.order } : {}),
        },
      });
      const page = enchargeApi.records(enchargeApi.isRecord(body) ? body['people'] : undefined);
      people.push(...page);
      if (page.length < size) {
        break;
      }
    }
    return enchargeApi.rows(people);
  },
});

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;
const PAGE_SIZE = 100;
