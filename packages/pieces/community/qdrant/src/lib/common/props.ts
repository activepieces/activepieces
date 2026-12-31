import { InputPropertyMap, Property } from '@activepieces/pieces-framework';

import { qdrantAuth } from '../auth';

function collectionName<R extends boolean>({
	required,
	displayName = 'Collection Name',
	description = 'Name of the Qdrant collection.',
}: PropParams<R>) {
	return Property.ShortText({ displayName, description, required, placeholder: 'my_collection' });
}

function must<R extends boolean>({
	required,
	displayName = 'Must Have',
	description = 'Payload values a point must have. The key id means the point ID. Typed values match text only: type [2024] or [true] to match a number or true/false.',
}: PropParams<R>) {
	return Property.Object({ displayName, description, required });
}

function mustNot<R extends boolean>({
	required,
	displayName = 'Must Not Have',
	description = 'Payload values a point must not have. The key id means the point ID. Typed values match text only: type [2024] or [true] to match a number or true/false.',
}: PropParams<R>) {
	return Property.Object({ displayName, description, required });
}

function getPointsBy<R extends boolean>({
	required,
	displayName = 'Select Points By',
	description = 'Pick points by their IDs or by a payload filter.',
}: PropParams<R>) {
	return Property.StaticDropdown({
		displayName,
		description,
		display: 'cards',
		options: {
			options: [
				{ label: 'IDs', value: 'Ids', description: 'List IDs', icon: 'tag' },
				{ label: 'Filter', value: 'Filtering', description: 'Match payload', icon: 'filter' },
			],
		},
		defaultValue: 'Ids',
		required,
	});
}

function infosToGetPoint<R extends boolean>({
	required,
	displayName = 'Points',
	description = 'Which points to use.',
}: PropParams<R>) {
	return Property.DynamicProperties({
		auth: qdrantAuth,
		displayName,
		description,
		refreshers: ['getPointsBy'],
		props: async ({ getPointsBy }): Promise<InputPropertyMap> => {
			if (getPointsBy === 'Ids')
				return {
					ids: Property.ShortText({
						displayName: 'Point IDs',
						description: 'Comma-separated IDs, or a JSON array.',
						placeholder: '1, 2, 5c56c793-69f3-4fbf-87e6-c4bf54c28c26',
						required: true,
					}),
				};
			return {
				must: must({ required: false }),
				must_not: mustNot({ required: false }),
			};
		},
		required,
	});
}

export const qdrantProps = {
	collectionName,
	must,
	mustNot,
	getPointsBy,
	infosToGetPoint,
};

export type PropParams<R extends boolean> = {
	required: R;
	displayName?: string;
	description?: string;
};
