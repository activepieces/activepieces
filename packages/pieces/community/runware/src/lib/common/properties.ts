import { MarkdownVariant, Property } from '@activepieces/pieces-framework';

const height = ({ required = true }) =>
  Property.Number({
    displayName: 'Height',
    description: 'In pixels.',
    required: required,
    width: 'half',
  });

const width = ({ required = true }) =>
  Property.Number({
    displayName: 'Width',
    description: 'In pixels.',
    required: required,
    width: 'half',
  });

const model = ({ placeholder }: { placeholder: string }) =>
  Property.ShortText({
    displayName: 'Model',
    description: 'AIR ID from the Runware Model Explorer at my.runware.ai/models.',
    placeholder,
    required: true,
  });

const sizeInfo = Property.MarkDown({
  value: 'Width and height must be multiples of 64, from 128 to 2048.',
  variant: MarkdownVariant.INFO,
});

const steps = Property.Number({
  displayName: 'Steps',
  description: 'More steps add detail but take longer. 1 to 100.',
  required: false,
  advanced: true,
});

const CFGScale = Property.Number({
  displayName: 'CFG Scale',
  description: 'How closely to follow the prompt, 1 to 30. Higher is stricter.',
  required: false,
  advanced: true,
});

const scheduler = Property.ShortText({
  displayName: 'Scheduler',
  description: "Sampling method. Empty uses the model's default.",
  required: false,
  advanced: true,
});

const positivePrompt = Property.LongText({
  displayName: 'Prompt',
  description: 'Describe the result, in 2 to 3,000 characters.',
  placeholder: 'A red fox in a snowy forest, golden hour',
  required: true,
});

const negativePrompt = Property.LongText({
  displayName: 'Negative Prompt',
  description: 'What to keep out of the result.',
  placeholder: 'blurry, text, watermark',
  required: false,
});

export const generateImagesFromText = {
  model: model({ placeholder: 'runware:101@1' }),
  positivePrompt,
  negativePrompt,
  sizeInfo,
  height: height({ required: true }),
  width: width({ required: true }),
  steps,
  CFGScale,
  scheduler,
  seed: Property.Number({
    displayName: 'Seed',
    description: 'Use the same seed to get the same image again.',
    required: false,
    advanced: true,
  }),
  vae: Property.ShortText({
    displayName: 'VAE',
    description: 'AIR ID of a VAE, only if the model needs a specific one.',
    required: false,
    advanced: true,
  }),
  clipSkip: Property.Number({
    displayName: 'CLIP Skip',
    description: 'Extra CLIP layers to skip, 1 or 2. Changes how the prompt is read.',
    required: false,
    advanced: true,
  }),
};

export const generateImagesFromExistingImage = {
  seedImage: Property.ShortText({
    displayName: 'Image URL',
    description: 'Public URL of the image to start from.',
    placeholder: 'https://example.com/photo.jpg',
    required: true,
  }),
  model: model({ placeholder: 'runware:101@1' }),
  positivePrompt,
  sizeInfo,
  height: height({ required: true }),
  width: width({ required: true }),
  negativePrompt,
  strength: Property.Number({
    displayName: 'Strength',
    description: 'How much to change the image: 0 keeps it, 1 replaces it.',
    required: false,
  }),
  steps,
  CFGScale,
  scheduler,
};

export const generateVideoFromText = {
  positivePrompt,
  negativePrompt,
  model: model({ placeholder: 'klingai:5@3' }),
  duration: Property.Number({
    displayName: 'Duration',
    description: 'Length in seconds, 1 to 10.',
    required: false,
    width: 'half',
  }),
  fps: Property.Number({
    displayName: 'FPS',
    description: 'Frames per second, 15 to 60.',
    required: false,
    width: 'half',
  }),
  outputFormat: Property.StaticDropdown({
    displayName: 'Output Format',
    description: 'File type of the video.',
    required: false,
    width: 'half',
    options: {
      options: [
        { label: 'MP4', value: 'MP4' },
        { label: 'WEBM', value: 'WEBM' },
        { label: 'MOV', value: 'MOV' },
      ],
    },
  }),
  outputQuality: Property.Number({
    displayName: 'Output Quality',
    description: 'Compression, 20 to 99. Higher keeps more quality.',
    required: false,
    width: 'half',
  }),
  uploadEndpoint: Property.ShortText({
    displayName: 'Upload URL',
    description: 'Also uploads the file here with HTTP PUT. For cloud storage, use a presigned URL that allows PUT.',
    placeholder: 'https://my-bucket.s3.amazonaws.com/video.mp4',
    required: false,
    advanced: true,
  }),
  numberResults: Property.Number({
    displayName: 'Number of Videos',
    description: 'How many to make, 1 to 4, each with its own seed.',
    required: false,
  }),
};

export const imageBackgroundRemoval = {
  inputImage: Property.ShortText({
    displayName: 'Image URL',
    description: 'Public URL of the image to remove the background from.',
    placeholder: 'https://example.com/photo.jpg',
    required: true,
  }),
  model: model({ placeholder: 'runware:109@1' }),
  outputFormat: Property.StaticDropdown({
    displayName: 'Output Format',
    description: 'File type of the result.',
    required: false,
    width: 'half',
    options: {
      options: [
        { label: 'PNG', value: 'PNG' },
        { label: 'JPG', value: 'JPG' },
        { label: 'WEBP', value: 'WEBP' },
      ],
    },
  }),
  outputQuality: Property.Number({
    displayName: 'Output Quality',
    description: 'Compression, 20 to 99. Higher keeps more quality.',
    required: false,
    width: 'half',
  }),
  uploadEndpoint: Property.ShortText({
    displayName: 'Upload URL',
    description: 'Also uploads the file here with HTTP PUT. For cloud storage, use a presigned URL that allows PUT.',
    placeholder: 'https://my-bucket.s3.amazonaws.com/image.png',
    required: false,
    advanced: true,
  }),
};
