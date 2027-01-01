import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import {
	AppConnectionValueForAuthProperty,
	Property,
	StaticPropsValue,
	TriggerStrategy,
	createTrigger,
} from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';
import { workdayUtils } from '../common/utils';

const props = {
	sourceNotice: workdayProps.sourceNotice({
		extra:
			'To watch workers, use SOAP. REST returns no change date for Worker and Time Entry, so they cannot be watched that way. For Case, REST finds new cases, not updates.',
	}),
	source: workdayProps.source({ required: false }),
	module: workdayProps.module({
		required: false,
		description: 'Only for REST, where it is required.',
	}),
	businessObject: workdayProps.businessObject({
		required: true,
		changeTrackingOnly: true,
	}),
	dateField: workdayProps.dateField({
		required: false,
		description: 'Only for REST. Date field that shows when a record changed.',
	}),
	additionalFilters: Property.Json({
		displayName: 'Additional Filters',
		description: 'Only for REST. Extra query parameters, as JSON.',
		required: false,
	}),
};

const polling: Polling<
	AppConnectionValueForAuthProperty<typeof workdayAuth>,
	StaticPropsValue<typeof props>
> = {
	strategy: DedupeStrategy.TIMEBASED,
	items: async ({ auth, propsValue, lastFetchEpochMS }) => {
		if (propsValue.source === 'wws') {
			const { records, updatedThroughEpochMS } = await workdayApi.listChangedSoapObjects({
				auth,
				object: workdayUtils.resolveSoapObject({
					value: propsValue.businessObject['objectType'],
				}),
				sinceEpochMS: lastFetchEpochMS,
			});
			if (records.length === 0) {
				return [];
			}
			return [
				{
					epochMilliSeconds: updatedThroughEpochMS,
					data: { total_count: records.length, records },
				},
			];
		}
		const businessObject = workdayUtils.resolveBusinessObject({
			module: propsValue.module,
			selection: propsValue.businessObject,
		});
		const changed = await workdayApi.listChangedRestObjects({
			auth,
			businessObject,
			additionalFilters: propsValue.additionalFilters,
			dateField: propsValue.dateField,
			sinceEpochMS: lastFetchEpochMS,
		});
		if (changed.length === 0) {
			return [];
		}
		const module = workdayUtils.toWorkdayModule({
			module: propsValue.module ?? '',
		});
		const records = workdayUtils.formatOutputs({
			records: changed.map((entry) => entry.record),
			module,
		});

		return [
			{
				epochMilliSeconds: changed.reduce(
					(latest, entry) => Math.max(latest, entry.epochMilliSeconds),
					0,
				),
				data: {
					total_count: records.length,
					records,
				},
			},
		];
	},
};

export const newOrUpdatedBusinessObjectBatchTrigger = createTrigger({
	auth: workdayAuth,
	name: 'new_or_updated_business_object_batch',
	classification: 'READ',
	displayName: 'New/Updated Business Object (Batch)',
	description: 'Triggers with a batch of new or updated business objects in a single poll cycle.',
	aiMetadata: {
		description:
			"Fires once per poll cycle carrying every Workday business object created or changed since the previous poll as a single batch. With the SOAP source (the default, needs ISU credentials) it uses Workday's transaction log for Worker, Job Profile, Position, Job Requisition, or Evergreen Requisition. With the REST source it polls the Case collection (new cases only) or a custom REST path; REST Worker and Time Entry records carry no change date and fail. Recency is judged by a configurable date field (default lastFunctionallyUpdated). Use when the whole changed set should be processed at once instead of one flow run per record.",
	},
	propertyGroups: [
		{
			key: 'object',
			display: 'section',
			label: 'Object',
			icon: 'filter',
			props: ['sourceNotice', 'source', 'module', 'businessObject'],
		},
		{
			key: 'rest',
			display: 'section',
			label: 'REST options',
			icon: 'sliders',
			props: ['dateField', 'additionalFilters'],
		},
	],
	props,
	sampleData: {
		total_count: 2,
		records: [
			{
				job_requisition_id: 'req-001',
				title: 'Software Engineer',
				location: 'Remote',
				application_status: 'Open',
			},
		],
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
