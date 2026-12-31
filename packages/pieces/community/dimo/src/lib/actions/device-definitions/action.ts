import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpError, QueryParams } from '@activepieces/pieces-common';
import { dimoAuth } from '../../auth';
import { DimoClient } from '../../common/helpers';

const deviceDefinitionApiAction = createAction({
	auth: dimoAuth,
	name: 'device-definitions-decode-vin',
	classification: 'READ',
	displayName: 'Decode VIN',
	description: 'Get the device definition ID that matches a VIN.',
	audience: 'both',
	aiMetadata: { description: 'Decode a VIN (plus its 3-letter ISO country code) into a DIMO device definition ID identifying the make/model/year. A pure lookup that returns the same definition for the same VIN, so it is idempotent; pick it when you have a concrete VIN and need its canonical device definition, versus the Search Device Definitions action when you only have free-text make/model/year search terms.', idempotent: true },
	propertyGroups: [
		{ key: 'vehicle', display: 'section', label: 'Vehicle', icon: 'tag', props: ['vin', 'countryCode'] },
	],
	props: {
		countryCode: Property.ShortText({
			displayName: 'Country Code',
			description: '3-letter code of the country the vehicle is from.',
			required: true,
			placeholder: 'USA',
		}),
		vin: Property.ShortText({
			displayName: 'VIN',
			description: '17-character Vehicle Identification Number.',
			required: true,
			placeholder: '1HGCM66886A015965',
		}),
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;

		const { countryCode, vin } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});
		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const response = await dimo.decodeVin({ developerJwt, vin, countryCode });

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});

const deviceDefinitionsSearchAction = createAction({
	auth: dimoAuth,
	name: 'device-definitions-lookup-device-definitions',
	classification: 'SEARCH',
	displayName: 'Search Device Definitions',
	description: 'Find vehicle makes, models and years in the DIMO catalog.',
	audience: 'both',
	aiMetadata: { description: 'Search the DIMO device-definition catalog by free-text query plus optional make/model/year filters, with pagination. Read-only search; pick it when you only have descriptive terms (e.g. "Lexus gx 2023") rather than a concrete VIN, in which case use Decode VIN instead.', idempotent: true },
	propertyGroups: [
		{ key: 'search', display: 'section', label: 'Search', icon: 'text', props: ['query'] },
		{ key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['makeSlug', 'modelSlug', 'year'] },
		{ key: 'results', display: 'section', label: 'Results', icon: 'inbox', props: ['page', 'pageSize'] },
	],
	props: {
		query: Property.ShortText({
			displayName: 'Search Text',
			required: true,
			placeholder: 'Lexus GX 2023',
		}),
		makeSlug: Property.ShortText({
			displayName: 'Make',
			description: 'Use hyphens, not spaces.',
			required: false,
			width: 'half',
			placeholder: 'land-rover',
		}),
		modelSlug: Property.ShortText({
			displayName: 'Model',
			description: 'Use hyphens, not spaces.',
			required: false,
			width: 'half',
			placeholder: 'model-3',
		}),
		year: Property.Number({
			displayName: 'Year',
			required: false,
		}),
		page: Property.Number({
			displayName: 'Page',
			description: 'Empty means the first.',
			required: false,
			width: 'half',
		}),
		pageSize: Property.Number({
			displayName: 'Page Size',
			description: 'Empty means 20.',
			required: false,
			width: 'half',
		}),
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;
		const { query, makeSlug, modelSlug, year, page, pageSize } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const params: QueryParams = {};
			params['query'] = query;
			if (makeSlug) params['makeSlug'] = makeSlug.trim().replace(/\s+/g, '-');
			if (modelSlug) params['modelSlug'] = modelSlug.trim().replace(/\s+/g, '-');
			if (year) params['year'] = year.toString();
			if (page) params['page'] = page.toString();
			if (pageSize) params['pageSize'] = pageSize.toString();

			const response = await dimo.deviceSearch({ developerJwt, params });

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});

export const deviceDefinitionApiActions = [
	deviceDefinitionApiAction,
	deviceDefinitionsSearchAction,
];
