import { tryCatch } from '@activepieces/pieces-framework';
import { Client, GraphError } from '@microsoft/microsoft-graph-client';

const batchChunkSize = 20;
const maxRetryDelayMs = 15000;
const unconfirmedStatuses = new Set([500, 502, 504]);

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelayMs(response: GraphBatchResponse): number {
	const retryAfter = response.headers?.['Retry-After'] ?? response.headers?.['retry-after'];
	const seconds = retryAfter ? Number(retryAfter) : NaN;
	if (Number.isFinite(seconds) && seconds > 0) {
		return Math.min(seconds * 1000, maxRetryDelayMs);
	}
	return 2000;
}

async function postChunk({
	client,
	requests,
}: {
	client: Client;
	requests: GraphBatchRequest[];
}): Promise<GraphBatchResponse[]> {
	const response = await client.api('/$batch').post({ requests });
	const responses = (response?.['responses'] ?? []) as GraphBatchResponse[];
	return responses;
}

async function runGraphBatch({
	client,
	requests,
}: {
	client: Client;
	requests: GraphBatchRequest[];
}): Promise<GraphBatchResponse[]> {
	const collected: GraphBatchResponse[] = [];

	for (let index = 0; index < requests.length; index += batchChunkSize) {
		const chunk = requests.slice(index, index + batchChunkSize);
		const { data: responses, error } = await tryCatch(() => postChunk({ client, requests: chunk }));
		if (error) {
			if (collected.length === 0) {
				throw error;
			}
			collected.push(...chunkFailure({ requests: chunk, error }));
			continue;
		}

		const throttled = responses.filter((item) => item.status === 429);
		if (throttled.length === 0) {
			collected.push(...responses);
			continue;
		}

		const waitMs = Math.max(...throttled.map((item) => retryDelayMs(item)));
		await delay(waitMs);

		const retryIds = new Set(throttled.map((item) => item.id));
		const retryRequests = chunk.filter((item) => retryIds.has(item.id));
		const { data: retriedData, error: retryError } = await tryCatch(() =>
			postChunk({ client, requests: retryRequests }),
		);
		const retried = retryError
			? chunkFailure({ requests: retryRequests, error: retryError })
			: retriedData;
		const retriedById = new Map(retried.map((item) => [item.id, item]));

		collected.push(...responses.map((item) => retriedById.get(item.id) ?? item));
	}

	return collected;
}

function chunkFailure({
	requests,
	error,
}: {
	requests: GraphBatchRequest[];
	error: unknown;
}): GraphBatchResponse[] {
	const isGraphError = error instanceof GraphError;
	const status = isGraphError && error.statusCode > 0 ? error.statusCode : 500;
	const code = isGraphError && error.code ? error.code : 'batchRequestFailed';
	const reason = error instanceof Error ? error.message : String(error);
	const message = unconfirmedStatuses.has(status)
		? `Microsoft Graph did not confirm this chunk, so these items may already have been applied. Check them before retrying. ${reason}`
		: reason;
	return requests.map((request) => ({
		id: request.id,
		status,
		body: { error: { code, message } },
	}));
}

function describeBatchFailure(response: GraphBatchResponse): string {
	const body = response.body;
	if (body && typeof body === 'object' && 'error' in body) {
		const graphError = (body as { error?: { code?: string; message?: string } }).error;
		const parts = [graphError?.code, graphError?.message].filter(Boolean);
		if (parts.length > 0) {
			return parts.join(': ');
		}
	}
	if (typeof body === 'string' && body.length > 0) {
		return body.slice(0, 500);
	}
	return `Microsoft Graph returned HTTP ${response.status} for this item.`;
}

export type GraphBatchRequest = {
	id: string;
	method: string;
	url: string;
	body?: unknown;
	headers?: Record<string, string>;
};

export type GraphBatchResponse = {
	id: string;
	status: number;
	body?: unknown;
	headers?: Record<string, string>;
};

export { runGraphBatch, describeBatchFailure };
