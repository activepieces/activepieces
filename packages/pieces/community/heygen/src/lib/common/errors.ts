import { HttpError } from '@activepieces/pieces-common';

function statusOf(error: unknown): number | undefined {
	return error instanceof HttpError ? error.response.status : undefined;
}

function loadFailureOf({ error, subject }: { error: unknown; subject: string }): string {
	return `Could not load ${subject}. ${reasonOf(error)}`;
}

function reasonOf(error: unknown): string {
	const status = statusOf(error);
	const message = vendorMessageOf(error);
	switch (status) {
		case 401:
			return message ? `HeyGen rejected your API key: ${message}` : 'Your API key is invalid or expired.';
		case 403:
			return message ? `HeyGen refused access: ${message}` : 'Your API key does not have permission for this.';
		case 429:
			return 'HeyGen is limiting requests. Try again in a minute.';
		default:
			return message && status !== undefined && status < 500
				? `HeyGen answered: ${message}`
				: 'Try again in a minute.';
	}
}

function vendorMessageOf(error: unknown): string | undefined {
	const body: unknown = error instanceof HttpError ? error.response.body : undefined;
	const detail = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;
	const message = typeof detail === 'object' && detail !== null && 'message' in detail ? detail.message : undefined;
	return typeof message === 'string' && message.trim() !== '' ? message.trim() : undefined;
}

export const heygenErrors = { statusOf, loadFailureOf, reasonOf };
