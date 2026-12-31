import { createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';
import { workdayUtils } from '../common/utils';

export const listCustomObjectDefinitionsBatchAction = createAction({
	auth: workdayAuth,
	name: 'list_custom_object_definitions_batch',
	classification: 'SEARCH',
	displayName: 'List Custom Object Definitions (Batch)',
	description: 'Lists all custom object definitions available in your Workday tenant.',
	audience: 'both',
	aiMetadata: {
		description:
			'Lists every custom object definition configured in the connected Workday tenant. Use as the discovery step before Get Custom Objects or Create/Update Custom Object, which both need a definition ID. Takes no inputs. Read-only and idempotent.',
		idempotent: true,
	},
	props: {
		connectionNotice: workdayProps.connectionNotice({ connection: 'oauth' }),
	},
	async run({ auth }) {
		const definitions = await workdayApi.listCustomObjectDefinitions({ auth });
		const flattened = definitions.map((item) => workdayUtils.flattenRecord({ value: item }));
		return {
			total_count: flattened.length,
			definitions: flattened,
		};
	},
});
