import { clarifaiAuth } from '../auth';
import { Property, createAction } from '@activepieces/pieces-framework';
import {
  CommonClarifaiProps,
  callClarifaiModel,
  cleanMultiOutputResponse,
  fileToInput,
} from '../common';

export const visualClassifierModelPredictAction = createAction({
  auth: clarifaiAuth,
  name: 'visual_classifier_model',
  classification: 'READ',
  description: 'Recognize concepts in an image or video with a Clarifai model.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs an image or video through a Clarifai visual classification model and returns the recognized concepts with confidence scores. Use to tag, categorize, or detect content in visual media; supply the model URL and the file as a URL or base64 bytes. Read-only inference, safe to repeat.',
    idempotent: true,
  },
  displayName: 'Classify Images or Videos',
  props: {
    modelUrl: CommonClarifaiProps.modelUrl,
    file: Property.File({
      description: 'The image or video to classify, as a URL or file.',
      displayName: 'Image or Video',
      placeholder: 'https://samples.clarifai.com/metro-north.jpg',
      required: true,
    }),
  },
  async run(ctx) {
    const { auth } = ctx;
    const { modelUrl, file } = ctx.propsValue;

    const input = fileToInput(file);

    const outputs = await callClarifaiModel({
      auth: auth.secret_text,
      modelUrl,
      input,
    });
    return cleanMultiOutputResponse(outputs);
  },
});

export const imageToTextModelPredictAction = createAction({
  auth: clarifaiAuth,
  name: 'image_text_model',
  classification: 'READ',
  description: 'Describe an image in words with a Clarifai model.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs an image through a Clarifai image-to-text model and returns the generated text (e.g. a caption or description). Use to describe or extract text from an image; supply the model URL and the file as a URL or base64 bytes. Read-only inference, safe to repeat.',
    idempotent: true,
  },
  displayName: 'Image to Text',
  props: {
    modelUrl: CommonClarifaiProps.modelUrl,
    file: Property.File({
      description: 'The image to describe, as a URL or file.',
      displayName: 'Image',
      placeholder: 'https://samples.clarifai.com/metro-north.jpg',
      required: true,
    }),
  },
  async run(ctx) {
    const { auth } = ctx;
    const { modelUrl, file } = ctx.propsValue;

    const input = fileToInput(file);

    const outputs = await callClarifaiModel({
      auth: auth.secret_text,
      modelUrl,
      input,
    });
    return cleanMultiOutputResponse(outputs);
  },
});
