import { HttpError } from '@activepieces/pieces-common';

function statusOf(error: unknown): number | undefined {
	return error instanceof HttpError ? error.response.status : undefined;
}

function loadFailureOf({ error, subject }: { error: unknown; subject: string }): string {
	const failure = `Could not load ${subject}.`;
	switch (statusOf(error)) {
		case 401:
			return `${failure} Your API key is invalid or expired.`;
		case 403:
			return `${failure} Your API key does not have permission to read them.`;
		case 429:
			return `${failure} HeyGen is limiting requests. Try again in a minute.`;
		default:
			return `${failure} Try again in a minute.`;
	}
}

export const heygenErrors = { statusOf, loadFailureOf };
