import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client, GraphError } from '@microsoft/microsoft-graph-client';
import { outlookBatchMoveMessagesAction } from '../src/lib/actions/outlook-batch-move-messages';
import {
	downloadAttachmentActionOutputSchema,
	findEmailActionOutputSchema,
	newAttachmentTriggerOutputSchema,
	newEmailTriggerOutputSchema,
} from '../src/lib/output-schemas';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Batch Move Messages when a later chunk gets no answer', () => {
	it('says the chunk may already have been applied', async () => {
		const messageIds = Array.from({ length: 25 }, (_, index) => `old-${index + 1}`);
		const post = vi
			.fn()
			.mockImplementationOnce(async ({ requests }: { requests: { id: string }[] }) => ({
				responses: requests.map((request) => ({ id: request.id, status: 201, body: { id: `new-${request.id}` } })),
			}))
			.mockRejectedValueOnce(new Error('socket hang up'));
		const client = { api: vi.fn(() => ({ post })) };
		vi.spyOn(Client, 'initWithMiddleware').mockReturnValue(client as unknown as Client);

		const result = await outlookBatchMoveMessagesAction.run({
			auth: { type: 'OAUTH2', access_token: 'token', props: {} },
			propsValue: { messageIds, destinationFolderId: 'archive' },
		} as never);

		expect(result).toMatchObject({ succeededCount: 20, failedCount: 5 });
		expect(JSON.stringify(result)).toContain('may already have been applied');
	});
});

describe('Batch Move Messages when a later chunk is rejected', () => {
	async function moveWithSecondChunk(secondChunk: () => Promise<unknown>) {
		const messageIds = Array.from({ length: 25 }, (_, index) => `old-${index + 1}`);
		const post = vi
			.fn()
			.mockImplementationOnce(async ({ requests }: { requests: { id: string }[] }) => ({
				responses: requests.map((request) => ({ id: request.id, status: 201, body: { id: `new-${request.id}` } })),
			}))
			.mockImplementationOnce(secondChunk);
		const client = { api: vi.fn(() => ({ post })) };
		vi.spyOn(Client, 'initWithMiddleware').mockReturnValue(client as unknown as Client);
		return JSON.stringify(
			await outlookBatchMoveMessagesAction.run({
				auth: { type: 'OAUTH2', access_token: 'token', props: {} },
				propsValue: { messageIds, destinationFolderId: 'archive' },
			} as never),
		);
	}

	it('keeps the plain Graph message on a 400', async () => {
		const output = await moveWithSecondChunk(async () => {
			throw new GraphError(400, 'Invalid batch payload.');
		});
		expect(output).toContain('Invalid batch payload.');
		expect(output).not.toContain('may already have been applied');
	});

	it('warns on a 504 from Graph', async () => {
		const output = await moveWithSecondChunk(async () => {
			throw new GraphError(504, 'Gateway timeout.');
		});
		expect(output).toContain('may already have been applied');
	});
});

describe('Batch Move Messages when the throttle retry gets no answer', () => {
	it('warns on the retried items', async () => {
		const messageIds = ['m-1', 'm-2'];
		const post = vi
			.fn()
			.mockImplementationOnce(async ({ requests }: { requests: { id: string }[] }) => ({
				responses: requests.map((request) => ({ id: request.id, status: 429, headers: { 'Retry-After': '0' }, body: {} })),
			}))
			.mockRejectedValueOnce(new Error('socket hang up'));
		const client = { api: vi.fn(() => ({ post })) };
		vi.spyOn(Client, 'initWithMiddleware').mockReturnValue(client as unknown as Client);
		const output = JSON.stringify(
			await outlookBatchMoveMessagesAction.run({
				auth: { type: 'OAUTH2', access_token: 'token', props: {} },
				propsValue: { messageIds, destinationFolderId: 'archive' },
			} as never),
		);
		expect(output).toContain('may already have been applied');
	});
});

describe('OData keys in the output schemas', () => {
	it('point at the literal @odata key, not a nested path', () => {
		const fields = [
			...newEmailTriggerOutputSchema.fields,
			...(findEmailActionOutputSchema.fields.find((field) => field.key === 'result')?.listItems ?? []),
			...newAttachmentTriggerOutputSchema.fields,
			...(downloadAttachmentActionOutputSchema.fields[0].listItems ?? []),
		];
		const odata = fields.filter((field) => field.key.startsWith('@odata.'));
		expect(odata.length).toBe(6);
		for (const field of odata) {
			expect(field.value).toBe(`['${field.key}']`);
		}
	});
});
