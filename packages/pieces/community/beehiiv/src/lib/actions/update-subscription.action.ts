<<<<<<< HEAD
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
=======
import { Property, createAction } from '@activepieces/pieces-framework';
>>>>>>> origin/main
import { customFields, publicationId, subscriptionId } from '../common/props';
import { beehiivAuth } from '../common/auth';
import { apiKeyOf, beehiivClient, pathFor } from '../common/client';
import { aiInput } from '../common/ai-props';
import { beehiivOutputSchemas } from '../common/output-schemas';

export const updateSubscriptionAction = createAction({
	auth: beehiivAuth,
	name: 'update_subscription',
	classification: 'WRITE',
	displayName: 'Update Subscription',
	description: 'Update an existing subscription. Fields you leave empty are not changed.',
	audience: 'human',
	aiMetadata: {
		description:
			'Updates an existing beehiiv subscription by publication and subscription ID: tier, Stripe customer ID, custom fields, or unsubscribe. Fields left empty are not changed. Repeating the same update leaves the same end state.',
		idempotent: true,
	},
	outputSchema: beehiivOutputSchemas.humanCreateOrUpdateSubscription,
	props: {
		publicationId: publicationId,
		subscriptionId: subscriptionId(true),
		changes_info: Property.MarkDown({
			value: 'Empty fields keep their current value. Toggles are always sent.',
			variant: MarkdownVariant.INFO,
		}),
		tier: Property.StaticDropdown({
			displayName: 'Subscription Tier',
			description: 'New tier for this subscriber.',
			required: false,
			width: 'half',
			options: {
				options: [
					{ label: 'Free', value: 'free' },
					{ label: 'Premium', value: 'premium' },
				],
			},
		}),
		stripe_customer_id: Property.ShortText({
			displayName: 'Stripe Customer ID',
			description: 'Links the subscriber to a Stripe customer.',
			placeholder: 'cus_123',
			required: false,
			width: 'half',
		}),
		unsubscribe: Property.Checkbox({
			displayName: 'Unsubscribe',
<<<<<<< HEAD
			description: 'Unsubscribe this person from the publication.',
=======
			description: 'Check to unsubscribe this subscription from the publication. Leaving it unchecked changes nothing.',
>>>>>>> origin/main
			required: false,
		}),
		custom_fields: customFields,
	},
	propertyGroups: [
		{
			key: 'subscriber',
			display: 'section',
			label: 'Subscriber',
			icon: 'user',
			props: ['publicationId', 'subscriptionId'],
		},
		{
			key: 'changes',
			display: 'section',
			label: 'Changes',
			icon: 'sliders',
			props: ['changes_info', 'tier', 'stripe_customer_id', 'unsubscribe', 'custom_fields'],
		},
	],
	async run(context) {
		const { publicationId, subscriptionId, tier, stripe_customer_id, unsubscribe } = context.propsValue;

<<<<<<< HEAD
		const custom_fields = context.propsValue.custom_fields ?? {};

		const body: Record<string, unknown> = {};

		if (tier) {
			body['tier'] = tier;
		}
		if (stripe_customer_id) {
			body['stripe_customer_id'] = stripe_customer_id;
		}
		if (unsubscribe !== undefined) {
			body['unsubscribe'] = unsubscribe;
		}

		const transformedCustomFields = Object.entries(custom_fields)
			.filter(([_, value]) => {
=======
		const transformedCustomFields = Object.entries(context.propsValue.custom_fields ?? {})
			.filter(([, value]) => {
>>>>>>> origin/main
				if (Array.isArray(value)) {
					return value.length > 0;
				}
				return value !== undefined && value !== null && value !== '';
			})
			.map(([name, value]) => ({ name, value }));

		const body: Record<string, unknown> = {};
		if (tier !== undefined && tier !== null && tier !== '') {
			body['tier'] = tier;
		}
		if (stripe_customer_id !== undefined && stripe_customer_id !== null && stripe_customer_id !== '') {
			body['stripe_customer_id'] = stripe_customer_id;
		}
		if (unsubscribe === true) {
			body['unsubscribe'] = true;
		}
		if (transformedCustomFields.length > 0) {
			body['custom_fields'] = transformedCustomFields;
		}

<<<<<<< HEAD
		const response = await beehiivApiCall({
			apiKey: context.auth.secret_text,
			method: HttpMethod.PUT,
			resourceUri: `/publications/${publicationId}/subscriptions/${subscriptionId}`,
=======
		const response = await beehiivClient.request({
			apiKey: apiKeyOf(context.auth),
			method: 'PUT',
			path: pathFor(['publications', publicationId, 'subscriptions', aiInput.requireText({ value: subscriptionId, label: 'Subscription ID' })]),
			operation: 'update subscription',
>>>>>>> origin/main
			body,
		});

		return response.body;
	},
});
