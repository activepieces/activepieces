import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioApiCall } from '../common/client';
import { attioAuth } from '../auth';
import { callRecordingIdDropdown, meetingIdDropdown } from '../common/props';
import { getCallTranscriptOutputSchema } from '../output-schemas';

export const getCallTranscriptAction = createAction({
	auth: attioAuth,
	name: 'get_call_transcript',
	outputSchema: getCallTranscriptOutputSchema,
	classification: 'READ',
	displayName: 'Get Call Transcript',
	description: 'Gets the full transcript of a call recording.',
	audience: 'human',
	aiMetadata: { description: 'Retrieves the full transcript for a specific call recording, identified by its meeting ID and call recording ID. Use this to obtain the spoken text of a recorded call, typically after a call-recording event. Read-only and idempotent.', idempotent: true },
	props: {
		meeting_id: meetingIdDropdown({
			displayName: 'Meeting',
			description: 'The meeting that contains the call recording.',
			required: true,
		}),
		call_recording_id: callRecordingIdDropdown({
			displayName: 'Call Recording',
			description: 'The call recording to fetch the transcript for.',
			required: true,
		}),
	},
	async run(context) {
		const { meeting_id, call_recording_id } = context.propsValue;

		const resourceUri = `/meetings/${meeting_id}/call_recordings/${call_recording_id}/transcript`;

		const firstPage = await fetchTranscriptPage({
			accessToken: context.auth.secret_text,
			resourceUri,
			cursor: undefined,
		});

		const seenCursors = new Set<string>();
		const segments = [...(firstPage.data.transcript ?? [])];
		let rawTranscript = firstPage.data.raw_transcript;
		let nextCursor = firstPage.pagination?.next_cursor;

		while (typeof nextCursor === 'string' && nextCursor.length > 0 && !seenCursors.has(nextCursor)) {
			seenCursors.add(nextCursor);
			const page = await fetchTranscriptPage({
				accessToken: context.auth.secret_text,
				resourceUri,
				cursor: nextCursor,
			});
			segments.push(...(page.data.transcript ?? []));
			const pageRaw = page.data.raw_transcript;
			if (typeof pageRaw === 'string' && pageRaw.length > 0) {
				rawTranscript = typeof rawTranscript === 'string' && rawTranscript.length > 0
					? (rawTranscript === pageRaw ? rawTranscript : `${rawTranscript}\n${pageRaw}`)
					: pageRaw;
			}
			nextCursor = page.pagination?.next_cursor;
		}

		return {
			data: {
				...firstPage.data,
				...(rawTranscript === undefined ? {} : { raw_transcript: rawTranscript }),
				transcript: segments,
			},
			pagination: { next_cursor: null },
		};
	},
});

function fetchTranscriptPage({ accessToken, resourceUri, cursor }: FetchTranscriptPageParams) {
	return attioApiCall<TranscriptPage>({
		accessToken,
		method: HttpMethod.GET,
		resourceUri,
		query: cursor === undefined ? undefined : { cursor },
	});
}

type FetchTranscriptPageParams = {
	accessToken: string;
	resourceUri: string;
	cursor: string | undefined;
};

type TranscriptPage = {
	data: {
		transcript?: Array<Record<string, unknown>>;
		raw_transcript?: string;
		[key: string]: unknown;
	};
	pagination?: { next_cursor?: string | null };
};
