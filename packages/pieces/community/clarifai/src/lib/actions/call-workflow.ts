import { clarifaiAuth } from '../auth';
import {
  MarkdownVariant,
  Property,
  createAction,
} from '@activepieces/pieces-framework';
import {
  CommonClarifaiProps,
  callClarifaiWorkflow,
  cleanPostWorkflowResultsResponse,
  fileToInput,
} from '../common';

export const workflowPredictAction = createAction({
  auth: clarifaiAuth,
  name: 'workflow_predict',
  classification: 'READ',
  description: 'Run one input through a Clarifai workflow of several models.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs a single input (image, video, text, or audio) through a multi-model Clarifai workflow and returns the per-model results. Use to apply a chained pipeline of Clarifai models in one call; supply the workflow URL and a file as a URL or base64 bytes, matching the data type the workflow expects. Read-only prediction that stores nothing, so repeating the call yields the same results.',
    idempotent: true,
  },
  displayName: 'Run Workflow',
  props: {
    workflowUrl: CommonClarifaiProps.workflowUrl,
    workflowNote: Property.MarkDown({
      value:
        "The file must match the workflow's first model: image, video, text or audio.",
      variant: MarkdownVariant.INFO,
    }),
    file: Property.File({
      description: 'The input to run through the workflow, as a URL or file.',
      displayName: 'File',
      placeholder: 'https://samples.clarifai.com/metro-north.jpg',
      required: true,
    }),
  },
  async run(ctx) {
    const { auth } = ctx;
    const { workflowUrl, file } = ctx.propsValue;

    const input = fileToInput(file);

    const outputs = await callClarifaiWorkflow({
      auth: auth.secret_text,
      workflowUrl,
      input,
    });
    return cleanPostWorkflowResultsResponse(outputs);
  },
});
