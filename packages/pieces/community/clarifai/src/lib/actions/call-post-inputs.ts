import { clarifaiAuth } from '../auth';
import { Property, createAction } from '@activepieces/pieces-framework';
import {
  callPostInputs,
  cleanMultiInputResponse,
  fileToInput,
} from '../common';

export const postInputsAction = createAction({
  auth: clarifaiAuth,
  name: 'post_inputs',
  classification: 'WRITE',
  description: 'Add a file to a Clarifai app for search or training.',
  audience: 'both',
  aiMetadata: {
    description:
      'Uploads a file (image, video, audio, or text) as a new input into a specific Clarifai app, where it is stored for indexing, search, or training. Use to add data to a Clarifai dataset; requires the target user ID, app ID, and the file as a URL or base64 bytes. Each call appends a new input, so it is not idempotent.',
    idempotent: false,
  },
  displayName: 'Add Inputs',
  props: {
    userId: Property.ShortText({
      description: 'From the app URL.',
      displayName: 'User ID',
      placeholder: 'clarifai',
      width: 'half',
      required: true,
    }),
    appId: Property.ShortText({
      description: 'From the app URL.',
      displayName: 'App ID',
      placeholder: 'main',
      width: 'half',
      required: true,
    }),
    file: Property.File({
      description: 'An image, video, audio or text file, as a URL or file.',
      displayName: 'File',
      required: true,
    }),
  },
  propertyGroups: [
    {
      key: 'app',
      display: 'section',
      label: 'Add To',
      icon: 'inbox',
      props: ['userId', 'appId'],
    },
  ],
  async run(ctx) {
    const { auth } = ctx;
    const { userId, appId, file } = ctx.propsValue;

    const input = fileToInput(file);

    const inputs = await callPostInputs({
      auth: auth.secret_text,
      userId,
      appId,
      input,
    });
    return cleanMultiInputResponse(inputs);
  },
});
