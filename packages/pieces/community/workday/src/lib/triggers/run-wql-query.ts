import dayjs from 'dayjs';

import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import {
	AppConnectionValueForAuthProperty,
	MarkdownVariant,
	Property,
	StaticPropsValue,
	TriggerStrategy,
	createTrigger,
} from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

const props = {
	queryNotice: Property.MarkDown({
		value:
			'The query must return the date column named below, with a time. If the column is missing, misspelt or holds only a date, new rows are missed.',
		variant: MarkdownVariant.WARNING,
	}),
	connectionNotice: workdayProps.connectionNotice({
		connection: 'oauth',
		extra:
			"Each check reads every row the query returns. For a large data source, add a date filter so the check does not time out, e.g. `WHERE createdMoment >= '2026-12-01 00:00:00Z'`.",
	}),
	query: Property.LongText({
		displayName: 'WQL Query',
		description: 'Workday Query Language, similar to SQL.',
		placeholder: 'SELECT worker, createdMoment FROM allWorkers',
		required: true,
	}),
	dateField: Property.ShortText({
		displayName: 'Date Field Name',
		description: 'Must match the date column in your query, e.g. createdMoment.',
		required: true,
		defaultValue: 'createdMoment',
	}),
};

const polling: Polling<
	AppConnectionValueForAuthProperty<typeof workdayAuth>,
	StaticPropsValue<typeof props>
> = {
	strategy: DedupeStrategy.TIMEBASED,
	items: async ({ auth, propsValue, lastFetchEpochMS }) => {
		const isTest = lastFetchEpochMS === 0;
		const items = isTest
			? (await workdayApi.runWql({ auth, query: propsValue.query })).data ?? []
			: await workdayApi.runWqlAll({ auth, query: propsValue.query });
		const dateField = propsValue.dateField;
		return items.flatMap((item) => {
			const dateValue = item[dateField];
			if (typeof dateValue !== 'string') return [];
			const epochMilliSeconds = dayjs(dateValue).valueOf();
			return epochMilliSeconds > lastFetchEpochMS ? [{ epochMilliSeconds, data: item }] : [];
		});
	},
};

export const runWqlQueryTrigger = createTrigger({
	auth: workdayAuth,
	name: 'run_wql_query',
	classification: 'READ',
	displayName: 'Run WQL Query',
	description: 'Triggers when new records are returned by a Workday Query Language (WQL) query.',
	aiMetadata: {
		description:
			'Fires when a custom Workday Query Language (WQL) query returns rows newer than the last poll, judged by a caller-named date/timestamp field. General-purpose change detector for any Workday dataset; use when no dedicated trigger fits. The query must select a date column and you must name it in the Date Field input.',
	},
	propertyGroups: [
		{
			key: 'query',
			display: 'section',
			label: 'Query',
			icon: 'code',
			props: ['queryNotice', 'connectionNotice', 'query', 'dateField'],
		},
	],
	props,
	sampleData: {
		id: 'record-001',
		createdMoment: '2026-04-01T10:00:00Z',
		descriptor: 'Sample Record',
	},
	type: TriggerStrategy.POLLING,
	async test(context) {
		return await pollingHelper.test(polling, context);
	},
	async onEnable(context) {
		await pollingHelper.onEnable(polling, context);
	},
	async onDisable(context) {
		await pollingHelper.onDisable(polling, context);
	},
	async run(context) {
		return await pollingHelper.poll(polling, context);
	},
});
