import { DropdownState, Property } from '@activepieces/pieces-framework';

import { senderAuth } from '../auth';
import { senderApi } from './api';

function groupId<R extends boolean>({
	required,
	displayName = 'Group',
	description = 'Select a group',
}: PropParams<R>) {
	return Property.Dropdown<string, R, typeof senderAuth>({
		auth: senderAuth,
		displayName,
		description,
		required,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return disabledOptions({ placeholder: NOT_CONNECTED });
			}
			try {
				const { data: groups = [] } = await senderApi.listGroups({ auth });
				return {
					disabled: false,
					options: groups.map((group) => ({ label: group.title, value: group.id })),
				};
			} catch (error) {
				return disabledOptions({ placeholder: 'Failed to load groups. Check your connection.' });
			}
		},
	});
}

function groupIds<R extends boolean>({
	required,
	displayName = 'Groups',
	description = 'Select one or more groups',
}: PropParams<R>) {
	return Property.MultiSelectDropdown<string, R, typeof senderAuth>({
		auth: senderAuth,
		displayName,
		description,
		required,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return disabledOptions({ placeholder: NOT_CONNECTED });
			}
			try {
				const { data: groups = [] } = await senderApi.listGroups({ auth });
				return {
					disabled: false,
					options: groups.map((group) => ({ label: group.title, value: group.id })),
				};
			} catch (error) {
				return disabledOptions({ placeholder: 'Failed to load groups. Check your connection.' });
			}
		},
	});
}

function subscriber<R extends boolean>({
	required,
	displayName = 'Subscriber',
	description = 'Lists the first 50 subscribers; map an email for others.',
}: PropParams<R>) {
	return Property.Dropdown<string, R, typeof senderAuth>({
		auth: senderAuth,
		displayName,
		description,
		required,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return disabledOptions({ placeholder: NOT_CONNECTED });
			}
			try {
				const { data: subscribers = [] } = await senderApi.listSubscribers({ auth, limit: 50 });
				return {
					disabled: false,
					options: subscribers.map((sub) => ({ label: sub.email, value: sub.email })),
				};
			} catch (error) {
				return disabledOptions({ placeholder: 'Failed to load subscribers. Check your connection.' });
			}
		},
	});
}

function subscribers<R extends boolean>({
	required,
	displayName = 'Subscribers',
	description = 'Lists the first 50 subscribers; map emails for others.',
}: PropParams<R>) {
	return Property.MultiSelectDropdown<string, R, typeof senderAuth>({
		auth: senderAuth,
		displayName,
		description,
		required,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return disabledOptions({ placeholder: NOT_CONNECTED });
			}
			try {
				const { data: subscribers = [] } = await senderApi.listSubscribers({ auth, limit: 50 });
				return {
					disabled: false,
					options: subscribers.map((sub) => ({ label: sub.email, value: sub.email })),
				};
			} catch (error) {
				return disabledOptions({ placeholder: 'Failed to load subscribers. Check your connection.' });
			}
		},
	});
}

function campaignId<R extends boolean>({
	required,
	displayName = 'Campaign',
	description = 'Lists your first 50 draft campaigns.',
}: PropParams<R>) {
	return Property.Dropdown<string, R, typeof senderAuth>({
		auth: senderAuth,
		displayName,
		description,
		required,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return disabledOptions({ placeholder: NOT_CONNECTED });
			}
			try {
				const { data: campaigns = [] } = await senderApi.listCampaigns({
					auth,
					limit: 50,
					status: 'DRAFT',
				});
				return {
					disabled: false,
					options: campaigns.map((c) => ({ label: c.title || c.subject || c.id, value: c.id })),
				};
			} catch (error) {
				return disabledOptions({ placeholder: 'Failed to load campaigns. Check your connection.' });
			}
		},
	});
}

function disabledOptions({ placeholder }: { placeholder: string }): DropdownState<never> {
	return { disabled: true, options: [], placeholder };
}

export const senderProps = { groupId, groupIds, subscriber, subscribers, campaignId };

const NOT_CONNECTED = 'Please connect your Sender account first';

export type PropParams<R extends boolean> = {
	required: R;
	displayName?: string;
	description?: string;
};
