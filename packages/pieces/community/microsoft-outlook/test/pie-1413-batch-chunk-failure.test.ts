import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client, GraphError } from '@microsoft/microsoft-graph-client';
import { outlookBatchMoveMessagesAction } from '../src/lib/actions/outlook-batch-move-messages';

type BatchRequest = { id: string; method: string; url: string };

function serviceUnavailable(): GraphError {
	const error = new GraphError(503, 'The service is temporarily unavailable.');
	error.code = 'serviceNotAvailable';
	return error;
}

function fakeGraphClient(post: (body: { requests: BatchRequest[] }) => Promise<unknown>) {
	const fake = { api: vi.fn(() => ({ post })) };
	vi.spyOn(Client, 'initWithMiddleware').mockReturnValue(fake as unknown as Client);
	return fake;
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Batch Move Messages when a later $batch chunk fails', () => {
	it('still reports the messages the first chunk already moved, with their new IDs', async () => {
		const messageIds = Array.from({ length: 25 }, (_, index) => `old-${index + 1}`);
		const post = vi
			.fn()
			.mockImplementationOnce(async ({ requests }: { requests: BatchRequest[] }) => ({
				responses: requests.map((request) => ({
					id: request.id,
					status: 201,
					headers: { 'Content-Type': 'application/json' },
					body: { id: `new-${request.id}`, parentFolderId: 'archive' },
				})),
			}))
			.mockRejectedValueOnce(serviceUnavailable());
		fakeGraphClient(post);

		const outcome = await outlookBatchMoveMessagesAction
			.run({
				auth: { type: 'OAUTH2', access_token: 'token', props: {} },
				propsValue: { messageIds, destinationFolderId: 'archive' },
			} as never)
			.then(
				(value) => ({ reported: value }),
				(error: Error) => ({ stepFailed: error.message }),
			);

		const firstChunkMoved = messageIds
			.slice(0, 20)
			.map((messageId, index) => ({ messageId, newMessageId: `new-${index + 1}` }));
		expect(outcome, 'the 20 already-moved messages and their new IDs must reach the agent').toMatchObject({
			reported: {
				success: false,
				requestedCount: 25,
				succeededCount: 20,
				failedCount: 5,
				succeeded: firstChunkMoved,
			},
		});

		expect(post).toHaveBeenCalledTimes(2);
		expect(post.mock.calls[0][0].requests).toHaveLength(20);
		expect(post.mock.calls[1][0].requests).toHaveLength(5);
	});
});
