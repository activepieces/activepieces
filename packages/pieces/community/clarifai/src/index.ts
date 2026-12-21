import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { clarifaiAskLLM } from './lib/actions/ask-llm';
import { audioToTextModelPredictAction } from './lib/actions/call-audio-model';
import {
  imageToTextModelPredictAction,
  visualClassifierModelPredictAction,
} from './lib/actions/call-image-model';
import { postInputsAction } from './lib/actions/call-post-inputs';
import {
  textClassifierModelPredictAction,
  textToTextModelPredictAction,
} from './lib/actions/call-text-model';
import { workflowPredictAction } from './lib/actions/call-workflow';
import { clarifaiGenerateIGM } from './lib/actions/generate-igm';
import { clarifaiAuth } from './lib/auth';
import { CLARIFAI_API_URL } from './lib/common';

export const clarifai = createPiece({
  displayName: 'Clarifai',
  description: 'AI-powered visual recognition',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/clarifai.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  authors: ["akatechis","zeiler","Salem-Alaa","kishanprmr","MoShizzle","abuaboud"],
  auth: clarifaiAuth,
  actions: [
    clarifaiAskLLM,
    clarifaiGenerateIGM,
    visualClassifierModelPredictAction,
    textClassifierModelPredictAction,
    imageToTextModelPredictAction,
    textToTextModelPredictAction,
    audioToTextModelPredictAction,
    postInputsAction,
    workflowPredictAction,
    createCustomApiCallAction({
      baseUrl: () => CLARIFAI_API_URL,
      auth: clarifaiAuth,
      authMapping: async (auth) => ({
        Authorization: `Key ${auth.secret_text}`,
      }),
      props: {
        url: {
          description: `Full URL, or a path relative to ${CLARIFAI_API_URL}`,
          placeholder: '/models',
        },
      },
    }),
  ],
  triggers: [],
});
