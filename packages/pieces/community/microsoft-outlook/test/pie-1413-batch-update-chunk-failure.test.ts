import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client, GraphError } from '@microsoft/microsoft-graph-client';
import { outlookBatchUpdateMessagesAction } from '../src/lib/actions/outlook-batch-update-messages';

type BatchRequest = { id: string; method: string; url: string };

function serviceUnavailable(): GraphError {
	const error = new GraphError(503, 'The service is temporarily unavailable.');
	error.code = 'serviceNotAvailable';
	return error;
}

function ok({ requests }: { requests: BatchRequest[] }) {
	return {
		responses: requests.map((request) => ({ id: request.id, status: 200, body: { id: request.id } })),
	};
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Batch Update Messages when a middle $batch chunk fails', () => {
	it('reports the applied chunks as succeeded, the failed chunk as failed, and still sends the last chunk', async () => {
		const messageIds = Array.from({ length: 45 }, (_, index) => `m-${index + 1}`);
		const post = vi
			.fn()
			.mockImplementationOnce(async (body: { requests: BatchRequest[] }) => ok(body))
			.mockRejectedValueOnce(serviceUnavailable())
			.mockImplementationOnce(async (body: { requests: BatchRequest[] }) => ok(body));
		vi.spyOn(Client, 'initWithMiddleware').mockReturnValue({ api: vi.fn(() => ({ post })) } as unknown as Client);

		const result = (await outlookBatchUpdateMessagesAction.run({
			auth: { type: 'OAUTH2', access_token: 'token', props: {} },
			propsValue: { messageIds, isRead: 'true' },
		} as never)) as { succeededCount: number; failedCount: number; failed: { messageId: string; status: number; error: string }[] };

		expect(post).toHaveBeenCalledTimes(3);
		expect(result.succeededCount).toBe(25);
		expect(result.failedCount).toBe(20);
		expect(result.failed[0]).toEqual({
			messageId: 'm-21',
			status: 503,
			error: 'serviceNotAvailable: The service is temporarily unavailable.',
		});
	});

	it('still fails the step when the very first chunk cannot be sent', async () => {
		const post = vi.fn().mockRejectedValueOnce(serviceUnavailable());
		vi.spyOn(Client, 'initWithMiddleware').mockReturnValue({ api: vi.fn(() => ({ post })) } as unknown as Client);

		await expect(
			outlookBatchUpdateMessagesAction.run({
				auth: { type: 'OAUTH2', access_token: 'token', props: {} },
				propsValue: { messageIds: ['m-1'], isRead: 'true' },
			} as never),
		).rejects.toThrow();
	});
});
