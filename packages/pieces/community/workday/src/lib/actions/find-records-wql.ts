import { createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const findRecordsWqlAction = createAction({
	auth: workdayAuth,
	name: 'find_records_wql',
	classification: 'SEARCH',
	displayName: 'Find Records (WQL)',
	description: 'Executes a Workday Query Language (WQL) query and returns the results.',
	audience: 'both',
	aiMetadata: {
		description:
			'Runs an arbitrary read-only Workday Query Language (WQL) query (e.g. SELECT workdayID, fullName FROM allWorkers) and returns the matching rows. Use as the general-purpose escape hatch to fetch any Workday data when no dedicated find action fits; you must supply a valid WQL statement. Read-only and idempotent.',
		idempotent: true,
	},
	props: {
		connectionNotice: workdayProps.connectionNotice({
			connection: 'oauth',
			extra: 'Returns the first page of results. To get every row, use **Get Report using WQL (Batch)**.',
		}),
		query: workdayProps.wqlQuery({ required: true }),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.runWql({ auth, query: propsValue.query });
	},
});
