import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';
import { castmagicRows } from '../common/rows';

export const runPromptAction = createAction({
  auth: castmagicAuth,
  name: 'run_prompt',
  displayName: 'Run Prompt on Recording',
  description: 'Have Castmagic write something from a recording, with one of your saved prompts or a new one',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Generates content from the transcript of one recording, using either a saved custom prompt or one-off prompt text (exactly one of the two). By default waits up to 4 minutes and returns the text; when it is not done by then, returns Timed Out true with the Output ID for Get Output. Needs a finished transcript and the Team plan or higher. Each call creates a new output, so a retry duplicates it. To ask a question across several recordings use Ask About Recordings.',
    idempotent: false,
  },
  props: {
    spaceId: castmagicProps.space({ description: 'Narrows the Recording and Saved Prompt lists below. Leave empty for your default space.' }),
    recordingId: castmagicProps.recording({ description: 'The recording to write from. Its transcript must be finished.' }),
    promptId: castmagicProps.prompt({
      description:
        'One of the prompts saved in the space of the recording. Only your own custom prompts can be run; Castmagic refuses its built-in ones. Leave empty when you fill in Prompt Text.',
    }),
    prompt: Property.LongText({
      displayName: 'Prompt Text',
      description: 'What Castmagic should write, for example "Write a LinkedIn post about this episode". Leave empty when you choose a Saved Prompt.',
      required: false,
    }),
    wait: Property.Checkbox({
      displayName: 'Wait for the Result',
      description: 'Waits up to 4 minutes for the text. Turn off to continue at once and fetch the text later with Get Output.',
      required: false,
      defaultValue: true,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const recordingId = String(propsValue.recordingId).trim();
    const promptId = castmagicApi.text(propsValue.promptId);
    const prompt = castmagicApi.text(propsValue.prompt);
    if (promptId !== undefined && prompt !== undefined) {
      throw new Error('Choose a Saved Prompt or fill in Prompt Text, not both. Castmagic runs one prompt at a time.');
    }
    if (promptId === undefined && prompt === undefined) {
      throw new Error('Choose a Saved Prompt or fill in Prompt Text, so Castmagic knows what to write.');
    }
    const body = await castmagicApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: `/recordings/${encodeURIComponent(recordingId)}/generate`,
      body: promptId === undefined ? { prompt } : { prompt_id: promptId },
    });
    const started = castmagicApi.isRecord(body) ? body : {};
    const outputId = castmagicApi.text(started['output_id']);
    const result = {
      output_id: started['output_id'] ?? null,
      output_type: started['output_type'] ?? null,
      prompt_id: started['prompt_id'] ?? null,
      recording_id: recordingId,
      status: started['status'] ?? null,
      text: null,
      created_at: null,
      timed_out: false,
      note: null,
    };
    if (propsValue.wait === false || outputId === undefined) {
      return { ...result, note: 'Castmagic is still writing. Use Get Output with this Output ID, or the Output Completed trigger, to get the text.' };
    }
    const { value: output, timedOut } = await castmagicApi.waitUntil({
      read: async () =>
        castmagicRows.output({
          value: castmagicRows.unwrap({
            body: await castmagicApi.call({ apiKey, method: HttpMethod.GET, path: `/outputs/${encodeURIComponent(outputId)}` }),
            key: 'output',
          }),
        }),
      isDone: (row) => FINISHED.includes(String(row['status'])),
    });
    if (!timedOut && output['status'] !== 'completed') {
      throw new Error(`Castmagic did not finish the output (status: ${String(output['status'])}). Run the step again.`);
    }
    return {
      ...result,
      status: output['status'],
      text: output['text'],
      created_at: output['created_at'],
      timed_out: timedOut,
      note: timedOut ? 'Castmagic was still writing after 4 minutes. Use Get Output with this Output ID to get the text later.' : null,
    };
  },
});

const FINISHED = ['completed', 'failed', 'canceled'];
