import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { isNil } from '@activepieces/pieces-framework';
import { clockifyAuth } from '../auth';
import { clockifyApi } from '../common/api';
import { clockifyProps } from '../common/props';
import { webhookTimeEntryOutputSchema } from '../output-schemas';

const TRIGGER_KEY = 'new-timer-started-trigger';

export const newTimerStartedTrigger = createTrigger({
	auth: clockifyAuth,
	name: 'new-timer-started',
	outputSchema: webhookTimeEntryOutputSchema,
	classification: 'READ',
	displayName: 'New Timer Started',
	description: 'Triggers when a timer starts.',
	aiMetadata: {
		description:
			'Fires when a timer is started and begins running on the specified workspace, emitting the newly started time entry. Use to react to live timers as they begin.',
	},
	type: TriggerStrategy.WEBHOOK,
	props: {
		workspaceId: clockifyProps.workspaceId({ required: true }),
	},
	async onEnable(context) {
		const { workspaceId } = context.propsValue;

		const response = await clockifyApi.createWebhook({
			auth: context.auth,
			workspaceId,
			url: context.webhookUrl,
			webhookEvent: 'NEW_TIMER_STARTED',
			triggerSourceType: 'WORKSPACE_ID',
			triggerSource: [workspaceId],
		});

		await context.store.put<string>(TRIGGER_KEY, response.id);
	},
	async onDisable(context) {
		const { workspaceId } = context.propsValue;

		const webhookId = await context.store.get<string>(TRIGGER_KEY);

		if (!isNil(webhookId)) {
			await clockifyApi.deleteWebhook({ auth: context.auth, workspaceId, webhookId });
		}
	},
	async run(context) {
		return [context.payload.body];
	},
	sampleData: {
		id: '68453d0cf0c88d522704ab76',
		description: 'Test',
		userId: '684446430300f917a02c198a',
		billable: true,
		projectId: '68444b15551a9934b5034263',
		timeInterval: {
			start: '2025-06-16T07:05:00Z',
			end: null,
			duration: null,
			timeZone: 'Asia/Calcutta',
			offsetStart: 19800,
			offsetEnd: 19800,
			zonedStart: '2025-06-16T12:35:00',
			zonedEnd: null,
		},
		workspaceId: '684446430300f917a02c198b',
		isLocked: false,
		hourlyRate: null,
		costRate: null,
		customFieldValues: [],
		type: 'REGULAR',
		kioskId: null,
		approvalStatus: null,
		projectCurrency: null,
		currentlyRunning: true,
		project: {
			name: 'Test',
			clientId: '',
			workspaceId: '684446430300f917a02c198b',
			billable: true,
			estimate: {
				estimate: 'PT0S',
				type: 'AUTO',
			},
			color: '#039BE5',
			archived: false,
			clientName: '',
			duration: 'PT47H12M45S',
			note: '',
			activeEstimate: 'NONE',
			timeEstimate: {
				includeNonBillable: true,
				estimate: 0,
				type: 'AUTO',
				resetOption: null,
			},
			budgetEstimate: null,
			id: '68444b15551a9934b5034263',
			public: true,
			template: false,
		},
		task: {
			name: 'test',
			projectId: '68444b15551a9934b5034263',
			assigneeId: '684446430300f917a02c198a',
			assigneeIds: ['684446430300f917a02c198a'],
			userGroupIds: [],
			estimate: 'PT0S',
			status: 'ACTIVE',
			workspaceId: '684446430300f917a02c198b',
			budgetEstimate: 0,
			billable: true,
			hourlyRate: null,
			costRate: null,
			auditMetadata: {
				updatedAt: 1749306307000,
			},
			id: '68444badb7688b61f151284d',
			duration: 'PT35H24M41S',
		},
		user: {
			id: '684446430300f917a02c198a',
			name: 'johndoe',
			status: 'ACTIVE',
		},
		tags: [
			{
				name: 'new',
				workspaceId: '684446430300f917a02c198b',
				archived: false,
				id: '68452a1b0300f917a02f30bc',
			},
		],
	},
});
