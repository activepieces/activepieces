import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { tickTickApiCall } from './client';
import { ticktickAuth } from '../auth';

interface DropdownParams {
	displayName: string;
	description?: string;
	required: boolean;
}

export const projectId = (params: DropdownParams) =>
	Property.Dropdown({
		displayName: params.displayName,
		description: params.description,
		required: params.required,
		auth: ticktickAuth,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return {
					disabled: true,
					placeholder: 'Connect your TickTick account first.',
					options: [],
				};
			}

			const authValue = auth;
			const response = await tickTickApiCall<{ id: string; name: string }[]>({
				accessToken: authValue.access_token,
				method: HttpMethod.GET,
				resourceUri: '/project',
			});

			const projects = [...(response || []), { id: 'inbox', name: 'Inbox' }];

			return {
				disabled: false,
				options: projects.map((project) => {
					return {
						label: project.name,
						value: project.id,
					};
				}),
			};
		},
	});

export const taskId = (params: DropdownParams) =>
	Property.Dropdown({
		auth: ticktickAuth,
		displayName: params.displayName,
		description: params.description,
		required: params.required,
		refreshers: ['projectId'],
		options: async ({ auth, projectId }) => {
			if (!auth) {
				return {
					disabled: true,
					placeholder: 'Connect your TickTick account first.',
					options: [],
				};
			}

			if (!projectId) {
				return {
					disabled: true,
					placeholder: 'Select a list first.',
					options: [],
				};
			}

			const authValue = auth;
			const response = await tickTickApiCall<{ tasks?: { id: string; title: string }[] }>({
				accessToken: authValue.access_token,
				method: HttpMethod.GET,
				resourceUri: `/project/${projectId}/data`,
			});

			const tasks = response.tasks ?? [];

			if (tasks.length === 0) {
				return {
					disabled: false,
					options: [],
					placeholder: 'No open tasks in this list.',
				};
			}

			return {
				disabled: false,
				options: tasks.map((task) => {
					return {
						label: task.title,
						value: task.id,
					};
				}),
			};
		},
	});
