import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

const MAX_RELATIONSHIPS_PER_REQUEST = 1000;
const MIN_SCORE = 0;
const MAX_SCORE = 10;

const USER_RELATIONSHIP_TYPE_OPTIONS = [
  { label: 'Met in person', value: 'met_in_person' },
  { label: 'Worked together', value: 'worked_together' },
  { label: 'Studied together', value: 'studied_together' },
  { label: 'Attended event', value: 'attended_event' },
  { label: 'Introduced by someone', value: 'introduced_by_someone' },
];

type PersonRow = {
  identifier?: string;
  score?: number;
  user_relationship_type?: string;
};

export const importRelationships = createAction({
  auth: villageAuth,
  name: 'import_relationships',
  classification: 'WRITE',
  displayName: 'Import Relationships',
  description:
    'Add people you know offline to your network, by email or LinkedIn URL.',
  audience: 'human',
  aiMetadata: {
    description:
      'Import up to 1000 manual relationships into the network graph, each identified by email or LinkedIn URL with an optional 0-10 strength score and relationship type. Effectively idempotent per person: re-importing the same identifier updates that relationship rather than duplicating it. Use to add people known offline who would not surface from a synced integration.',
    idempotent: true,
  },
  outputSchema: villageSchemas.importRelationships,
  propertyGroups: [
    {
      key: 'people',
      display: 'section',
      label: 'Who to Import',
      icon: 'users',
      props: ['info', 'people'],
    },
    {
      key: 'defaults',
      display: 'section',
      label: 'Defaults',
      icon: 'sliders',
      props: ['min_score'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'One row per person: an email or LinkedIn URL, plus an optional score.',
      variant: MarkdownVariant.INFO,
    }),
    people: Property.Array({
      displayName: 'People',
      description: 'Up to 1,000 people to add to your network.',
      required: true,
      defaultValue: [],
      properties: {
        identifier: Property.ShortText({
          displayName: 'Identifier',
          description: 'An email address or LinkedIn URL.',
          placeholder: 'jane@example.com',
          required: true,
        }),
        score: Property.Number({
          displayName: 'Score',
          description: '0 to 10; higher means a stronger relationship.',
          required: false,
        }),
        user_relationship_type: Property.StaticDropdown({
          displayName: 'Relationship Type',
          description: 'Optional category for how you know this person',
          required: false,
          options: {
            options: USER_RELATIONSHIP_TYPE_OPTIONS,
          },
        }),
      },
    }),
    min_score: Property.Number({
      displayName: 'Default Score',
      description: 'Score from 0 to 10 for rows without their own score.',
      required: false,
      display: 'stepper',
      min: MIN_SCORE,
      max: MAX_SCORE,
      step: 1,
    }),
  },
  async run(context) {
    const { people, min_score } = context.propsValue;

    const rows: PersonRow[] = villageApi.objectRows(people).map((row) => ({
      identifier: villageApi.rowText({ row, key: 'identifier' }),
      score: villageApi.rowNumber({ row, key: 'score' }),
      user_relationship_type: villageApi.rowText({ row, key: 'user_relationship_type' }),
    }));

    if (rows.length === 0) {
      throw new Error('At least one person is required');
    }
    if (rows.length > MAX_RELATIONSHIPS_PER_REQUEST) {
      throw new Error(
        `Maximum ${MAX_RELATIONSHIPS_PER_REQUEST} people allowed per request (got ${rows.length})`,
      );
    }

    if (min_score !== undefined && min_score !== null) {
      if (min_score < MIN_SCORE || min_score > MAX_SCORE) {
        throw new Error(
          `Default Score must be between ${MIN_SCORE} and ${MAX_SCORE} (got ${min_score})`,
        );
      }
    }

    const peoplePayload = rows.map((row, index) => {
      const identifier = (row.identifier ?? '').trim();
      if (!identifier) {
        throw new Error(`Person ${index + 1} is missing an Identifier`);
      }
      const item: Record<string, unknown> = { identifier };
      if (row.score !== undefined && row.score !== null) {
        if (row.score < MIN_SCORE || row.score > MAX_SCORE) {
          throw new Error(
            `Score for person ${index + 1} must be between ${MIN_SCORE} and ${MAX_SCORE} (got ${row.score})`,
          );
        }
        item['score'] = row.score;
      }
      if (row.user_relationship_type) {
        item['user_relationship_type'] = row.user_relationship_type;
      }
      return item;
    });

    const body: Record<string, unknown> = { people: peoplePayload };
    if (min_score !== undefined && min_score !== null) {
      body['min_score'] = min_score;
    }

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/user/relationships`,
      body,
    });
    return response;
  },
});
