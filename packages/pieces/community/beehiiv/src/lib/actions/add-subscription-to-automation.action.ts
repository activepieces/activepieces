<<<<<<< HEAD
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
=======
import { Property, createAction } from '@activepieces/pieces-framework';
>>>>>>> origin/main
import { beehiivAuth } from '../common/auth';
import { automationId, publicationId, subscriptionId } from '../common/props';
import { apiKeyOf, beehiivClient, pathFor } from '../common/client';
import { DOUBLE_OPT_VALUES, aiInput } from '../common/ai-props';
import { beehiivOutputSchemas } from '../common/output-schemas';

export const addSubscriptionToAutomationAction = createAction({
	auth: beehiivAuth,
	name: 'add_subscription_to_automation',
	classification: 'WRITE',
	displayName: 'Add Subscription to Automation',
	description: 'Adds an existing subscription to an automation. The automation must have an active "Add by API" trigger.',
	audience: 'both',
	aiMetadata: {
		description:
			'Starts a beehiiv automation journey for an existing subscriber. Give exactly one of Subscription Email or Subscription ID, never both. The automation must be live with "api" in its trigger_events (see "List Automations"). Double Opt-in Override takes on, off or not_set. Each call can start another journey, so do not repeat it.',
		idempotent: false,
	},
	outputSchema: beehiivOutputSchemas.humanAddToAutomation,
	props: {
		publicationId: publicationId,
<<<<<<< HEAD
		automationId: automationId('Automation', 'Inactive automations are not listed.', true, true),
		subscriber_info: Property.MarkDown({
			value: 'Enter an email or pick a subscriber, not both.',
			variant: MarkdownVariant.INFO,
		}),
=======
		automationId: automationId({ displayName: 'Automation ID', description: 'Only automations with an active "Add by API" trigger accept subscribers.', required: true }),
>>>>>>> origin/main
		email: Property.ShortText({
			displayName: 'Email',
			placeholder: 'jane@example.com',
			required: false,
		}),
		subscription_id: subscriptionId(),
		double_opt_override: Property.ShortText({
			displayName: 'Double Opt-in Override',
<<<<<<< HEAD
			description: "Enter on or off to override the publication's double opt-in setting.",
			placeholder: 'on',
=======
			description: 'Override the publication double opt-in setting for this subscriber: on, off or not_set.',
>>>>>>> origin/main
			required: false,
			advanced: true,
		}),
	},
	propertyGroups: [
		{
			key: 'automation',
			display: 'section',
			label: 'Automation',
			icon: 'send',
			props: ['publicationId', 'automationId'],
		},
		{
			key: 'subscriber',
			display: 'section',
			label: 'Subscriber',
			icon: 'user',
			props: ['subscriber_info', 'email', 'subscription_id'],
		},
	],
	async run(context) {
<<<<<<< HEAD
		const { publicationId, automationId, email, subscription_id, double_opt_override } =
			context.propsValue;

		if (!email && !subscription_id) {
			throw new Error('Enter an email or pick a subscriber.');
=======
		const { publicationId, automationId, email, subscription_id } = context.propsValue;
		const emailText = aiInput.optionalText(email);
		const subscriptionIdText = aiInput.optionalText(subscription_id);
		if (emailText === undefined && subscriptionIdText === undefined) {
			throw new Error('Either Subscription Email or Subscription ID must be provided.');
>>>>>>> origin/main
		}
		const doubleOptOverride = aiInput.oneOf({ value: aiInput.optionalText(context.propsValue.double_opt_override)?.toLowerCase(), label: 'Double Opt-in Override', allowed: DOUBLE_OPT_VALUES });

		const response = await beehiivClient.request({
			apiKey: apiKeyOf(context.auth),
			method: 'POST',
			path: `${pathFor(['publications', publicationId, 'automations', aiInput.requireText({ value: automationId, label: 'Automation ID' })])}/journeys`,
			operation: 'add subscription to automation',
			body: {
				email: emailText,
				subscription_id: subscriptionIdText,
				double_opt_override: doubleOptOverride,
			},
		});

		return response.body;
	},
});
