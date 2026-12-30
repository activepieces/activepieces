import { intercomAuth } from '../auth';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { intercomClient } from '../common';
import dayjs from 'dayjs';
import { dataEventOutputSchema } from '../output-schemas';

export const createDataEventAction = createAction({
	auth: intercomAuth,
	name: 'create-data-event',
	classification: 'WRITE',
	displayName: 'Create Data Event',
	description: 'Submits a data event for a contact.',
	audience: 'both',
	aiMetadata: {
		description:
			'Submit a data (tracking) event against a contact, identified by their Intercom ID, external User ID, or email. Records something the contact did (an event name) with an optional metadata payload of string values. Each call logs a new event, so it is not idempotent.',
		idempotent: false,
	},
	propertyGroups: [
		{ key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['identifierType', 'identifierValue'] },
		{ key: 'event', display: 'section', label: 'Event', icon: 'calendar', props: ['info', 'eventName', 'metadata'] },
	],
	props: {
		identifierType: Property.StaticDropdown({
			displayName: 'Identify Contact By',
			required: true,
			display: 'cards',
			defaultValue: 'email',
			options: {
				disabled: false,
				options: [
					{ label: 'Email', value: 'email' },
					{ label: 'Intercom ID', value: 'id' },
					{ label: 'User ID', value: 'user_id' },
				],
			},
		}),
		identifierValue: Property.ShortText({
			displayName: 'Identifier Value',
			required: true,
		}),
		info: Property.MarkDown({
			value: 'Metadata values are sent as text.',
			variant: MarkdownVariant.INFO,
		}),
		eventName: Property.ShortText({
			displayName: 'Event Name',
			placeholder: 'order-completed',
			required: true,
		}),
		metadata: Property.Object({
			displayName: 'Metadata',
			description: 'Optional key/value pairs describing the event.',
			required: false,
		}),
		createdAt: Property.DateTime({
			displayName: 'Created At',
			description: 'When the event happened. Defaults to now if left empty.',
			required: false,
			advanced: true,
		}),
	},
	outputSchema: dataEventOutputSchema,
	async run(context) {
		const { identifierType, identifierValue, eventName, createdAt, metadata } =
			context.propsValue;

		const client = await intercomClient(context.auth);

		const createdAtUnix = createdAt ? dayjs(createdAt).unix() : dayjs().unix();
		const stringMetadata = metadata
			? Object.fromEntries(
					Object.entries(metadata).map(([key, value]) => [key, String(value)]),
			  )
			: undefined;

		await client.events.create(
			identifierType === 'id'
				? { id: identifierValue, event_name: eventName, created_at: createdAtUnix, metadata: stringMetadata }
				: identifierType === 'user_id'
				? { user_id: identifierValue, event_name: eventName, created_at: createdAtUnix, metadata: stringMetadata }
				: { email: identifierValue, event_name: eventName, created_at: createdAtUnix, metadata: stringMetadata },
		);

		return { success: true };
	},
});
