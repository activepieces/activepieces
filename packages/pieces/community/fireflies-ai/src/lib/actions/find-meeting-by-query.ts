import { createAction, Property } from '@activepieces/pieces-framework';
import { firefliesAiAuth } from '../auth';
import { firefliesClient, FirefliesRecord } from '../common/client';
import { firefliesInput } from '../common/props';
import { firefliesQueries, GraphqlVariableSpec } from '../common/queries';
import { firefliesOutputSchemas } from '../output-schemas';

export const findMeetingByQueryAction = createAction({
<<<<<<< HEAD
	auth: firefliesAiAuth,
	name: 'find_meeting_by_query',
	classification: 'SEARCH',
	displayName: 'Search Meetings',
	description: 'Finds meetings by title, host, participant or date.',
	audience: 'both',
	aiMetadata: { description: 'Searches Fireflies meeting transcripts, optionally filtered by title, host email, participant email, and/or date, paging through all matches. Use when locating meetings by attributes rather than a known ID; leaving all filters empty returns the full meeting history. Read-only and idempotent.', idempotent: true },
	props: {
		title: Property.ShortText({
			displayName: 'Meeting Title',
			required: false,
			icon: 'text',
			placeholder: 'Weekly sync',
		}),
		hostEmail: Property.ShortText({
			displayName: 'Host Email',
			required: false,
			icon: 'user',
			placeholder: 'ana@acme.com',
		}),
		participantEmail: Property.ShortText({
			displayName: 'Participant Email',
			description: 'Meetings with this email among the attendees.',
			required: false,
			icon: 'users',
			placeholder: 'sam@acme.com',
		}),
		date: Property.DateTime({
			displayName: 'Date',
			description: 'Meetings from this day (UTC).',
			required: false,
			icon: 'calendar',
		}),
	},
	propertyGroups: [
		{ key: 'meeting', display: 'builder', label: 'Meeting', icon: 'text', props: ['title'] },
		{ key: 'people', display: 'builder', label: 'People', icon: 'users', props: ['hostEmail', 'participantEmail'] },
		{ key: 'time', display: 'builder', label: 'Time', icon: 'calendar', props: ['date'] },
	],
	async run({ propsValue, auth }) {
		const filterVariables: Record<string, any> = {};

		if (propsValue.title) {
			filterVariables['title'] = propsValue.title;
		}

		if (propsValue.hostEmail) {
			filterVariables['hostEmail'] = propsValue.hostEmail;
		}

		if (propsValue.participantEmail) {
			filterVariables['participantEmail'] = propsValue.participantEmail;
		}

		if (propsValue.date) {
			// Convert ISO string to milliseconds for the API
			const dateMs = new Date(propsValue.date).getTime();
			filterVariables['date'] = dateMs;
		}

		const query = `
			query Transcripts(
				$title: String
				$hostEmail: String
				$participantEmail: String
				$date: Float
				$limit: Int
  				$skip: Int
			) {
				transcripts(
					title: $title
					host_email: $hostEmail
					participant_email: $participantEmail
					date: $date
					limit: $limit
					skip: $skip
				) {
					id
					dateString
					privacy
					speakers 
					{
						id
						name
					}
					title
					host_email
					organizer_email
					calendar_id
					user 
					{
						user_id
						email
						name
						num_transcripts
						recent_meeting
						minutes_consumed
						is_admin
						integrations
					}
					fireflies_users
					participants
					date
					transcript_url
					audio_url
					video_url
					duration
					meeting_attendees 
					{
						displayName
						email
						phoneNumber
						name
						location
					}
					summary 
					{
						keywords
						action_items
						outline
						shorthand_bullet
						overview
						bullet_gist
						gist
						short_summary
						short_overview
						meeting_type
						topics_discussed
						transcript_chapters
					}
					cal_id
					calendar_type
					meeting_link
				}
			}
		`;

		const limit = 50;
		let skip = 0;
		let hasMore = true;
		const meetings = [];

		while (hasMore) {
			const variables = {
				...filterVariables,
				limit,
				skip,
			};

			const response = await httpClient.sendRequest<{
				data: { transcripts: Record<string, any>[] };
			}>({
				url: BASE_URL,
				method: HttpMethod.POST,
				authentication: {
					type: AuthenticationType.BEARER_TOKEN,
					token: auth.secret_text,
				},
				body: {
					query: query,
					variables,
				},
			});

			const transcripts = response?.body?.data?.transcripts || [];
			if (transcripts.length === 0) {
				hasMore = false;
			} else {
				meetings.push(...transcripts);
				skip += transcripts.length;
			}
		}

		return {
			found: meetings.length !== 0,
			meetings,
		};
	},
=======
  auth: firefliesAiAuth,
  name: 'find_meeting_by_query',
  classification: 'SEARCH',
  displayName: 'Find Meeting by Call Details',
  description: 'Searches meetings based on provided parameters. Returns up to 1,000 meetings; narrow the filters if more match.',
  audience: 'human',
  aiMetadata: {
    description:
      'Searches Fireflies meetings by title, host email, participant email and/or the 24 hours from a given date-time and returns every match with full details, up to 1,000 meetings. Fails when more than that match. Read-only and safe to retry.',
    idempotent: true,
  },
  outputSchema: firefliesOutputSchemas.findMeetingByQuery,
  props: {
    title: Property.ShortText({
      displayName: 'Meeting Title',
      description: 'Finds meetings whose title contains this text.',
      required: false,
    }),
    hostEmail: Property.ShortText({
      displayName: 'Host Email',
      description: 'Filter meetings by host email.',
      required: false,
    }),
    participantEmail: Property.ShortText({
      displayName: 'Participant Email',
      description: 'Filter meetings by participant email',
      required: false,
    }),
    date: Property.DateTime({
      displayName: 'Date',
      description: 'Finds meetings in the 24 hours starting at this date and time. Pick the date in the date picker to get that day in your time zone.',
      required: false,
    }),
  },
  async run({ propsValue, auth }) {
    const variables = buildFilters({
      title: propsValue.title,
      hostEmail: propsValue.hostEmail,
      participantEmail: propsValue.participantEmail,
      date: propsValue.date,
    });
    const title = firefliesInput.optionalText(propsValue.title);
    const query = firefliesQueries.searchTranscripts({
      variables: [...variables.specs, ...PAGE_SPECS],
      scope: title === undefined ? undefined : 'title',
      fields: 'full',
    });
    const meetings: FirefliesRecord[] = [];
    const startedAt = Date.now();
    for (let page = 0; page < MAX_PAGES; page++) {
      const remaining = RUN_DEADLINE_MS - (Date.now() - startedAt);
      if (remaining <= 0) {
        throw deadlineError({ pages: page });
      }
      const data = await withinDeadline({
        startedAt,
        pages: page,
        request: firefliesClient.graphql({
          apiKey: auth,
          query,
          variables: { ...variables.values, limit: PAGE_SIZE, skip: page * PAGE_SIZE },
          operation: `search meetings (page ${page + 1})`,
          timeoutMs: Math.min(REQUEST_TIMEOUT_MS, remaining),
        }),
      });
      const transcripts = firefliesClient.recordList(data['transcripts']);
      meetings.push(...transcripts);
      if (transcripts.length < PAGE_SIZE) {
        return { found: meetings.length > 0, meetings };
      }
    }
    const remaining = RUN_DEADLINE_MS - (Date.now() - startedAt);
    if (remaining <= 0) {
      throw deadlineError({ pages: MAX_PAGES });
    }
    const probe = await withinDeadline({
      startedAt,
      pages: MAX_PAGES,
      request: firefliesClient.graphql({
        apiKey: auth,
        query,
        variables: { ...variables.values, limit: 1, skip: MAX_PAGES * PAGE_SIZE },
        operation: 'search meetings (overflow check)',
        timeoutMs: Math.min(REQUEST_TIMEOUT_MS, remaining),
      }),
    });
    if (firefliesClient.recordList(probe['transcripts']).length === 0) {
      return { found: true, meetings };
    }
    throw new Error(
      `More than ${MAX_PAGES * PAGE_SIZE} meetings match these filters, which is more than this action returns. Narrow the search with a title, host, participant or date.`,
    );
  },
>>>>>>> origin/main
});

function buildFilters({ title, hostEmail, participantEmail, date }: { title: unknown; hostEmail: unknown; participantEmail: unknown; date: unknown }): { specs: GraphqlVariableSpec[]; values: Record<string, unknown> } {
  const specs: GraphqlVariableSpec[] = [];
  const values: Record<string, unknown> = {};
  const keyword = firefliesInput.optionalText(title);
  if (keyword !== undefined) {
    specs.push({ variable: 'keyword', argument: 'keyword', type: 'String!' });
    values['keyword'] = keyword;
  }
  const host = firefliesInput.optionalText(hostEmail);
  if (host !== undefined) {
    specs.push({ variable: 'hostEmail', argument: 'host_email', type: 'String!' });
    values['hostEmail'] = host;
  }
  const participant = firefliesInput.optionalText(participantEmail);
  if (host !== undefined && participant !== undefined) {
    throw new Error('Fireflies does not combine Host Email with Participant Email in one search. Fill in only one of them.');
  }
  if (participant !== undefined) {
    specs.push({ variable: 'participants', argument: 'participants', type: '[String!]' });
    values['participants'] = [participant];
  }
  const day = dayWindow(date);
  if (day !== undefined) {
    specs.push({ variable: 'fromDate', argument: 'fromDate', type: 'DateTime!' }, { variable: 'toDate', argument: 'toDate', type: 'DateTime!' });
    values['fromDate'] = day.fromDate;
    values['toDate'] = day.toDate;
  }
  return { specs, values };
}

function dayWindow(value: unknown): { fromDate: string; toDate: string } | undefined {
  const text = firefliesInput.optionalText(value);
  if (text === undefined) {
    return undefined;
  }
  const start = new Date(text).getTime();
  if (Number.isNaN(start)) {
    throw new Error(`Date must be a valid date (got "${text.slice(0, 50)}").`);
  }
  return { fromDate: new Date(start).toISOString(), toDate: new Date(start + DAY_MS - 1).toISOString() };
}

async function withinDeadline<T>({ startedAt, pages, request }: { startedAt: number; pages: number; request: Promise<T> }): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(deadlineError({ pages })), Math.max(0, RUN_DEADLINE_MS - (Date.now() - startedAt)));
  });
  try {
    return await Promise.race([
      request.catch((error: unknown) => {
        if (Date.now() - startedAt >= RUN_DEADLINE_MS) {
          throw deadlineError({ pages });
        }
        throw error;
      }),
      expired,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function deadlineError({ pages }: { pages: number }): Error {
  return new Error(
    `Searching meetings took longer than ${RUN_DEADLINE_MS / 1000} s after ${pages} page(s), so no partial result is returned. Narrow your filters with a title, host, participant or date.`,
  );
}

const PAGE_SIZE = 50;

const MAX_PAGES = 20;

const RUN_DEADLINE_MS = 240_000;

const REQUEST_TIMEOUT_MS = 60_000;

const DAY_MS = 24 * 60 * 60 * 1000;

const PAGE_SPECS: GraphqlVariableSpec[] = [
  { variable: 'limit', argument: 'limit', type: 'Int!' },
  { variable: 'skip', argument: 'skip', type: 'Int!' },
];
