import { HttpMethod } from '@activepieces/pieces-common';
import { DEDUPE_KEY_PROPERTY } from '@activepieces/pieces-framework';
import { heygenApiCall, heygenListAll } from './client';
import { heygenErrors } from './errors';

async function register({ apiKey, url, event }: { apiKey: string; url: string; event: string }): Promise<string> {
	try {
		return await createEndpoint({ apiKey, url, event });
	} catch (error) {
		if (heygenErrors.statusOf(error) !== 409) {
			throw error;
		}
	}

	const { items } = await heygenListAll<{ endpoint_id: string; url: string }>({
		apiKey,
		resourceUri: '/webhooks/endpoints',
		query: { limit: 100 },
		maxPages: 20,
	});
	const leftovers = items.filter((endpoint) => endpoint.url === url);
	if (leftovers.length === 0) {
		throw new Error(
			"HeyGen already has a webhook for this flow's URL but does not list it, so it cannot be replaced. Duplicate the flow to get a new URL, or ask HeyGen support to remove the old webhook.",
		);
	}
	for (const { endpoint_id: endpointId } of leftovers) {
		await remove({ apiKey, endpointId });
	}
	return createEndpoint({ apiKey, url, event });
}

async function remove({ apiKey, endpointId }: { apiKey: string; endpointId: string }): Promise<void> {
	try {
		await heygenApiCall({
			apiKey,
			method: HttpMethod.DELETE,
			resourceUri: `/webhooks/endpoints/${encodeURIComponent(endpointId)}`,
			apiVersion: 'v3',
		});
	} catch (error) {
		if (heygenErrors.statusOf(error) !== 404) {
			throw error;
		}
	}
}

function dedupeKeyOf(headers: Record<string, string> | undefined): Record<string, string> {
	const eventId = headers?.['x-heygen-event-id'];
	return eventId ? { [DEDUPE_KEY_PROPERTY]: `heygen:${eventId}` } : {};
}

async function createEndpoint({
	apiKey,
	url,
	event,
}: {
	apiKey: string;
	url: string;
	event: string;
}): Promise<string> {
	const response = await heygenApiCall<{ data: { endpoint_id: string } }>({
		apiKey,
		method: HttpMethod.POST,
		resourceUri: '/webhooks/endpoints',
		apiVersion: 'v3',
		body: { url, events: [event] },
	});
	return response.data.endpoint_id;
}

export const heygenWebhooks = { register, remove, dedupeKeyOf };
