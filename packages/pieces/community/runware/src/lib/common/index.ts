import { PieceAuth } from '@activepieces/pieces-framework';
import { Runware } from '@runware/sdk-js';
import * as properties from './properties';
import * as schemas from './schemas';
import {
    GenerateImagesParams,
    GenerateVideoFromTextParams,
    ImageBackgroundRemovalParams,
} from './types';

export const runwareAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `1. Sign in at [my.runware.ai](https://my.runware.ai).
2. Open **API Keys**.
3. Create a key and paste it here.`,
  required: true,
});

export const runwareCommon = {
  runwareClient: (apiKey: string) => {
    return new Runware({ apiKey });
  },

  // Properties
  generateImagesFromTextProperties: properties.generateImagesFromText,
  generateImagesFromExistingImageProperties:
    properties.generateImagesFromExistingImage,
  generateVideoFromTextProperties: properties.generateVideoFromText,
  imageBackgroundRemovalProperties: properties.imageBackgroundRemoval,

  // Schemas
  generateImagesFromTextSchema: schemas.generateImagesFromText,
  generateImagesFromExistingImageSchema:
    schemas.generateImagesFromExistingImage,
  generateVideoFromTextSchema: schemas.generateVideoFromText,
  imageBackgroundRemovalSchema: schemas.imageBackgroundRemoval,

  // API methods
  generateImages: async ({ apiKey, ...imageParams }: GenerateImagesParams) => {
    const client = runwareCommon.runwareClient(apiKey.secret_text);
    try {
      return await client.requestImages(imageParams);
    } finally {
      await client.disconnect();
    }
  },
  generateVideoFromText: async ({
    apiKey,
    ...videoParams
  }: GenerateVideoFromTextParams) => {
    const client = runwareCommon.runwareClient(apiKey.secret_text);
    try {
      return await client.videoInference(videoParams);
    } finally {
      await client.disconnect();
    }
  },
  imageBackgroundRemoval: async ({
    apiKey,
    ...imageParams
  }: ImageBackgroundRemovalParams) => {
    const client = runwareCommon.runwareClient(apiKey.secret_text);
    try {
      return await client.removeImageBackground(imageParams);
    } finally {
      await client.disconnect();
    }
  },
};
