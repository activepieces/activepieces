import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';

export const askAboutRecordingsAction = createAction({
  auth: castmagicAuth,
  name: 'ask_about_recordings',
  displayName: 'Ask About Recordings',
  description: 'Ask a question and get an answer based on the transcripts of up to 10 recordings',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Asks one question that Castmagic answers from the transcripts of 1 to 10 recordings. By default waits up to 4 minutes and returns the answer; when it is not done by then, returns Timed Out true with the Chat ID. Needs the Team plan or higher. Each call starts a new chat. To find which recordings mention something use Search; to save generated content on a recording use Run Prompt on Recording.',
    idempotent: false,
  },
  props: {
    message: Property.LongText({
      displayName: 'Question',
      description: 'What you want to know, for example "What were the main pricing objections?".',
      required: true,
    }),
    spaceId: castmagicProps.space({ description: 'Only narrows the Recordings list below. Leave empty to list recordings of every space.' }),
    recordingIds: castmagicProps.recordings({ description: 'The recordings to answer from, 10 at most.' }),
    wait: Property.Checkbox({
      displayName: 'Wait for the Answer',
      description: 'Waits up to 4 minutes for the answer. Turn off to continue at once with only the Chat ID.',
      required: false,
      defaultValue: true,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const recordingIds = castmagicApi.strings(propsValue.recordingIds);
    if (recordingIds.length < 1 || recordingIds.length > MAX_RECORDINGS) {
      throw new Error(`Choose between 1 and ${MAX_RECORDINGS} recordings to ask about. You chose ${recordingIds.length}.`);
    }
    const started = chat(
      await castmagicApi.call({
        apiKey,
        method: HttpMethod.POST,
        path: '/chat',
        body: { message: propsValue.message, recording_ids: recordingIds },
      })
    );
    const chatId = castmagicApi.text(started.chat_id);
    const result = { ...started, recording_ids: recordingIds.join(', '), timed_out: false, note: null };
    if (propsValue.wait === false || chatId === undefined) {
      return { ...result, note: `Castmagic is still answering. Read the answer later with Custom API Call: GET /chat/${chatId ?? '{chat_id}'}.` };
    }
    const { value: answered, timedOut } = await castmagicApi.waitUntil({
      read: async () => chat(await castmagicApi.call({ apiKey, method: HttpMethod.GET, path: `/chat/${encodeURIComponent(chatId)}` })),
      isDone: (item) => FINISHED.includes(String(item.status)),
    });
    if (!timedOut && answered.status !== 'completed') {
      throw new Error(`Castmagic did not finish the answer (status: ${String(answered.status)}). Run the step again.`);
    }
    return {
      ...result,
      status: answered.status,
      answer: answered.answer,
      timed_out: timedOut,
      note: timedOut ? `Castmagic was still answering after 4 minutes. Read the answer later with Custom API Call: GET /chat/${chatId}.` : null,
    };
  },
});

function chat(body: unknown): { chat_id: unknown; status: unknown; answer: unknown } {
  const item = castmagicApi.isRecord(body) ? body : {};
  return { chat_id: item['chat_id'] ?? null, status: item['status'] ?? null, answer: item['answer'] ?? null };
}

const MAX_RECORDINGS = 10;
const FINISHED = ['completed', 'failed', 'error', 'canceled'];
