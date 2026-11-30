import { Property, createAction } from '@activepieces/pieces-framework';
import { beehiivAuth } from '../common/auth';
import { automationId, customFields, publicationId } from '../common/props';
import { apiKeyOf, beehiivClient, pathFor } from '../common/client';
import { DOUBLE_OPT_VALUES, aiInput } from '../common/ai-props';
import { beehiivOutputSchemas } from '../common/output-schemas';

export const createSubscriptionAction = createAction({
	auth: beehiivAuth,
	name: 'create_subscription',
	classification: 'WRITE',
	displayName: 'Create Subscription',
	description: 'Creates a new subscription.',
	audience: 'human',
	aiMetadata: { description: 'Adds a subscriber (by email) to a beehiiv publication with optional tier, UTM attribution, custom fields and automation enrollment. If the email already exists, beehiiv returns the existing subscription instead of creating a duplicate. Unknown custom field names are returned in warnings. Repeating with Automation IDs can enroll the subscriber again, and with Send Welcome Email = yes can resend the welcome email.', idempotent: false },
	outputSchema: beehiivOutputSchemas.humanCreateOrUpdateSubscription,
	props: {
		publicationId: publicationId,
		email: Property.ShortText({
			displayName: 'Email',
			description: 'Email address to subscribe.',
			placeholder: 'jane@example.com',
			required: true,
		}),
		reactivate_existing: Property.Checkbox({
			displayName: 'Reactivate Existing',
			description: 'Resubscribe this email if it unsubscribed before, with their consent.',
			required: false,
			defaultValue: false,
		}),
		send_welcome_email: Property.Checkbox({
			displayName: 'Send Welcome Email',
			description: "Send the publication's welcome email to the new subscriber.",
			required: false,
			defaultValue: false,
		}),
		utm_source: Property.ShortText({
			displayName: 'UTM Source',
			placeholder: 'twitter',
			required: false,
			advanced: true,
		}),
		utm_medium: Property.ShortText({
			displayName: 'UTM Medium',
			placeholder: 'social',
			required: false,
			advanced: true,
		}),
		utm_campaign: Property.ShortText({
			displayName: 'UTM Campaign',
			placeholder: 'spring_launch',
			required: false,
			advanced: true,
		}),
		referring_site: Property.ShortText({
			displayName: 'Referring Site',
			placeholder: 'https://blog.example.com',
			required: false,
			advanced: true,
		}),
		referral_code: Property.ShortText({
			displayName: 'Referral Code',
			description: "A subscriber's referral code, to credit them for this signup.",
			required: false,
			advanced: true,
		}),
		tier: Property.StaticDropdown({
			displayName: 'Subscription Tier',
			required: false,
			width: 'half',
			options: {
				options: [
					{ label: 'Free', value: 'free' },
					{ label: 'Premium', value: 'premium' },
				],
			},
		}),
		custom_fields: customFields,
		stripe_customer_id: Property.ShortText({
			displayName: 'Stripe Customer ID',
			description: 'Links the subscriber to a Stripe customer.',
			placeholder: 'cus_123',
			required: false,
			width: 'half',
		}),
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
		premium_tier_ids: Property.Array({
			displayName: 'Premium Tier IDs',
			description: 'IDs of the premium tiers to give this subscriber.',
			required: false,
		}),
<<<<<<< HEAD
		automation_ids: automationId('Automations','Enroll the new subscriber in these automations.',false),
=======
		automation_ids: automationId({
			displayName: 'Automation IDs',
			description: 'Enroll the subscription into automations after their subscription has been created. The automation needs an active "Add by API" trigger.',
		}),
>>>>>>> origin/main
	},
	propertyGroups: [
		{
			key: 'subscriber',
			display: 'section',
			label: 'Subscriber',
			icon: 'user',
			props: ['publicationId', 'email', 'custom_fields'],
		},
		{
			key: 'signup',
			display: 'section',
			label: 'Sign-up',
			icon: 'send',
			props: ['reactivate_existing', 'send_welcome_email', 'automation_ids'],
		},
		{
			key: 'plan',
			display: 'section',
			label: 'Plan',
			icon: 'tag',
			props: ['tier', 'stripe_customer_id', 'premium_tier_ids'],
		},
	],
	async run(context) {
		const {
			publicationId,
			email,
			utm_campaign,
			utm_medium,
			tier,
			utm_source,
			reactivate_existing,
			referral_code,
			referring_site,
			send_welcome_email,
			stripe_customer_id,
		} = context.propsValue;
		const doubleOptOverride = aiInput.oneOf({ value: aiInput.optionalText(context.propsValue.double_opt_override)?.toLowerCase(), label: 'Double Opt-in Override', allowed: DOUBLE_OPT_VALUES });
		const customFields = Object.entries(context.propsValue.custom_fields ?? {})
			.filter(([, value]) => hasValue(value))
			.map(([name, value]) => ({ name, value }));
		const automationIds = aiInput.textList({ value: context.propsValue.automation_ids, label: 'Automation IDs' });
		const premiumTierIds = aiInput.textList({ value: context.propsValue.premium_tier_ids, label: 'Premium Tier IDs' });

<<<<<<< HEAD
		const customFields = context.propsValue.custom_fields ?? {};
		const automationIds = context.propsValue.automation_ids ?? [];
		const premiumTierIds = context.propsValue.premium_tier_ids ?? [];

		const transformedCustomFields = Object.entries(customFields)
			.filter(([_, value]) => {
				if (Array.isArray(value)) {
					return value.length > 0;
				}
				return value !== undefined && value !== null && value !== '';
			})
			.map(([key, value]) => ({
				name: key,
				value: value,
			}));

		const response = await beehiivApiCall({
			apiKey: context.auth.secret_text,
			method: HttpMethod.POST,
			resourceUri: `/publications/${publicationId}/subscriptions`,
=======
		const response = await beehiivClient.request({
			apiKey: apiKeyOf(context.auth),
			method: 'POST',
			path: `${pathFor(['publications', publicationId])}/subscriptions`,
			operation: 'create subscription',
>>>>>>> origin/main
			body: {
				email,
				reactivate_existing,
				send_welcome_email,
				utm_source,
				utm_campaign,
				utm_medium,
				referring_site,
				referral_code,
				double_opt_override: doubleOptOverride,
				tier,
				premium_tier_ids: premiumTierIds,
				stripe_customer_id,
<<<<<<< HEAD
				automation_ids: automationIds.length > 0 ? automationIds : undefined,
				custom_fields: transformedCustomFields.length > 0 ? transformedCustomFields : undefined,
=======
				automation_ids: automationIds,
				custom_fields: customFields.length > 0 ? customFields : undefined,
>>>>>>> origin/main
			},
		});

		return response.body;
	},
});

function hasValue(value: unknown): boolean {
	if (Array.isArray(value)) {
		return value.length > 0;
	}
	return value !== undefined && value !== null && value !== '';
}
