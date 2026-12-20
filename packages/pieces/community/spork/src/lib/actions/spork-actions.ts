import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sporkAuth } from '../auth';
import { sporkRequest } from '../common/client';

export const getBalance = createAction({
  auth: sporkAuth,
  name: 'get_balance',
  displayName: 'Get Balance',
  description: 'Check your current Spork credit balance and active rate limits (0 credits).',
  props: {},
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.GET, '/v1/balance');
  },
});

export const estimateCost = createAction({
  auth: sporkAuth,
  name: 'estimate_cost',
  displayName: 'Estimate Cost',
  description: 'Estimate credits needed for a workload before running (0 credits).',
  props: {
    tool: Property.StaticDropdown({
      displayName: 'Tool',
      required: true,
      options: {
        options: [
          { label: 'Website Screenshot', value: 'screenshot' },
          { label: 'URL to Markdown', value: 'url_to_markdown' },
          { label: 'URL to JSON', value: 'url_to_json' },
          { label: 'HTML to PDF', value: 'html_to_pdf' },
          { label: 'Background Removal', value: 'bg_remove' },
          { label: 'Image Transform', value: 'image_transform' },
          { label: 'Audio Transcription', value: 'transcribe' },
          { label: 'Image Generation', value: 'image_generate' },
        ],
      },
    }),
    quantity: Property.Number({
      displayName: 'Quantity',
      required: true,
      defaultValue: 1,
    }),
  },
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/estimate', {
      tool: context.propsValue.tool,
      quantity: context.propsValue.quantity,
    });
  },
});

export const takeScreenshot = createAction({
  auth: sporkAuth,
  name: 'take_screenshot',
  displayName: 'Take Website Screenshot',
  description: 'Capture a desktop, mobile, or full-page screenshot of a public webpage with optional cookie banner blocking.',
  props: {
    url: Property.ShortText({
      displayName: 'Website URL',
      description: 'Public URL to capture.',
      required: true,
    }),
    viewport_preset: Property.StaticDropdown({
      displayName: 'Viewport Preset',
      required: false,
      defaultValue: 'desktop',
      options: {
        options: [
          { label: 'Desktop', value: 'desktop' },
          { label: 'Mobile', value: 'mobile' },
          { label: 'Tablet', value: 'tablet' },
          { label: 'OG Image (1200x630)', value: 'og' },
        ],
      },
    }),
    full_page: Property.Checkbox({
      displayName: 'Full Page',
      description: 'Capture full scrollable height (2 credits).',
      required: false,
      defaultValue: false,
    }),
    block_banners: Property.Checkbox({
      displayName: 'Block Cookie Banners',
      required: false,
      defaultValue: true,
    }),
    type: Property.StaticDropdown({
      displayName: 'Image Format',
      required: false,
      defaultValue: 'png',
      options: {
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'WebP', value: 'webp' },
          { label: 'JPEG', value: 'jpeg' },
        ],
      },
    }),
  },
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/screenshot', {
      url: context.propsValue.url,
      viewport_preset: context.propsValue.viewport_preset ?? 'desktop',
      full_page: Boolean(context.propsValue.full_page),
      block_banners: context.propsValue.block_banners ?? true,
      type: context.propsValue.type ?? 'png',
    });
  },
});

export const extractMarkdown = createAction({
  auth: sporkAuth,
  name: 'extract_markdown',
  displayName: 'URL to Markdown',
  description: 'Convert a rendered webpage or document URL (PDF, DOCX, XLSX, CSV) into clean Markdown.',
  props: {
    url: Property.ShortText({
      displayName: 'URL',
      description: 'Public webpage or document URL.',
      required: true,
    }),
    only_main_content: Property.Checkbox({
      displayName: 'Only Main Content',
      description: 'Strip navigation, headers, and footers.',
      required: false,
      defaultValue: true,
    }),
  },
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/markdown', {
      url: context.propsValue.url,
      only_main_content: context.propsValue.only_main_content ?? true,
    });
  },
});

export const extractJson = createAction({
  auth: sporkAuth,
  name: 'extract_json',
  displayName: 'URL to JSON',
  description: 'Extract schema-validated structured JSON from a live webpage.',
  props: {
    url: Property.ShortText({
      displayName: 'Website URL',
      required: true,
    }),
    schema: Property.Json({
      displayName: 'JSON Schema',
      description: 'JSON Schema defining the structured output fields.',
      required: true,
      defaultValue: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
        },
      },
    }),
    instructions: Property.LongText({
      displayName: 'Instructions',
      description: 'Optional extraction instructions.',
      required: false,
    }),
  },
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/extract', {
      url: context.propsValue.url,
      schema: context.propsValue.schema,
      ...(context.propsValue.instructions ? { instructions: context.propsValue.instructions } : {}),
    });
  },
});

export const renderPdf = createAction({
  auth: sporkAuth,
  name: 'render_pdf',
  displayName: 'HTML or URL to PDF',
  description: 'Render HTML markup or a public webpage URL into a print-ready PDF.',
  props: {
    html: Property.LongText({
      displayName: 'HTML Markup',
      description: 'Raw HTML document to render (provide either HTML or URL).',
      required: false,
    }),
    url: Property.ShortText({
      displayName: 'Website URL',
      description: 'Public URL to render to PDF (provide either HTML or URL).',
      required: false,
    }),
    format: Property.StaticDropdown({
      displayName: 'Paper Format',
      required: false,
      defaultValue: 'A4',
      options: {
        options: [
          { label: 'A4', value: 'A4' },
          { label: 'Letter', value: 'Letter' },
          { label: 'Legal', value: 'Legal' },
        ],
      },
    }),
    landscape: Property.Checkbox({
      displayName: 'Landscape',
      required: false,
      defaultValue: false,
    }),
    print_background: Property.Checkbox({
      displayName: 'Print Background',
      required: false,
      defaultValue: true,
    }),
  },
  async run(context) {
    const body: Record<string, unknown> = {
      format: context.propsValue.format ?? 'A4',
      landscape: Boolean(context.propsValue.landscape),
      print_background: context.propsValue.print_background ?? true,
    };
    if (context.propsValue.html) body['html'] = context.propsValue.html;
    else if (context.propsValue.url) body['url'] = context.propsValue.url;
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/pdf', body);
  },
});

export const removeBackground = createAction({
  auth: sporkAuth,
  name: 'remove_background',
  displayName: 'Remove Image Background',
  description: 'Remove the background from an image URL to produce a transparent cutout.',
  props: {
    image_url: Property.ShortText({
      displayName: 'Image URL',
      required: true,
    }),
    format: Property.StaticDropdown({
      displayName: 'Output Format',
      required: false,
      defaultValue: 'png',
      options: {
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'WebP', value: 'webp' },
          { label: 'JPEG', value: 'jpeg' },
        ],
      },
    }),
    crop: Property.Checkbox({
      displayName: 'Crop Transparent Margin',
      required: false,
      defaultValue: false,
    }),
    bg_color: Property.ShortText({
      displayName: 'Background Hex Color',
      description: 'Optional solid hex background (e.g. #ffffff).',
      required: false,
    }),
  },
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/bg-remove', {
      image_url: context.propsValue.image_url,
      format: context.propsValue.format ?? 'png',
      crop: Boolean(context.propsValue.crop),
      ...(context.propsValue.bg_color ? { bg_color: context.propsValue.bg_color } : {}),
    });
  },
});

export const transformImage = createAction({
  auth: sporkAuth,
  name: 'transform_image',
  displayName: 'Transform Image',
  description: 'Resize, format convert (AVIF/WebP/PNG/JPEG), compress, or watermark an image URL.',
  props: {
    image_url: Property.ShortText({
      displayName: 'Image URL',
      required: true,
    }),
    format: Property.StaticDropdown({
      displayName: 'Target Format',
      required: false,
      defaultValue: 'webp',
      options: {
        options: [
          { label: 'WebP', value: 'webp' },
          { label: 'AVIF', value: 'avif' },
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
        ],
      },
    }),
    width: Property.Number({
      displayName: 'Width (px)',
      required: false,
    }),
    height: Property.Number({
      displayName: 'Height (px)',
      required: false,
    }),
    quality: Property.Number({
      displayName: 'Quality (1-100)',
      required: false,
      defaultValue: 85,
    }),
  },
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/image', {
      image_url: context.propsValue.image_url,
      ...(context.propsValue.format ? { format: context.propsValue.format } : {}),
      ...(context.propsValue.width ? { width: context.propsValue.width } : {}),
      ...(context.propsValue.height ? { height: context.propsValue.height } : {}),
      ...(context.propsValue.quality ? { quality: context.propsValue.quality } : {}),
    });
  },
});

export const transcribeAudio = createAction({
  auth: sporkAuth,
  name: 'transcribe_audio',
  displayName: 'Transcribe Audio',
  description: 'Zero-retention Whisper audio transcription from an audio file URL.',
  props: {
    audio_url: Property.ShortText({
      displayName: 'Audio URL',
      required: true,
    }),
    language: Property.ShortText({
      displayName: 'Language Code',
      description: 'Optional ISO-639-1 language code (e.g. en).',
      required: false,
    }),
    response_format: Property.StaticDropdown({
      displayName: 'Output Format',
      required: false,
      defaultValue: 'json',
      options: {
        options: [
          { label: 'JSON', value: 'json' },
          { label: 'Plain Text', value: 'text' },
          { label: 'SRT Subtitles', value: 'srt' },
          { label: 'VTT Subtitles', value: 'vtt' },
        ],
      },
    }),
  },
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/transcribe', {
      audio_url: context.propsValue.audio_url,
      ...(context.propsValue.language ? { language: context.propsValue.language } : {}),
      response_format: context.propsValue.response_format ?? 'json',
    });
  },
});

export const generateImage = createAction({
  auth: sporkAuth,
  name: 'generate_image',
  displayName: 'Generate Image',
  description: 'Generate an image from a text prompt with FLUX.2.',
  props: {
    prompt: Property.LongText({
      displayName: 'Prompt',
      required: true,
    }),
    model: Property.StaticDropdown({
      displayName: 'Model',
      required: false,
      defaultValue: 'klein-4b',
      options: {
        options: [
          { label: 'FLUX.2 Klein 4B (2 credits)', value: 'klein-4b' },
          { label: 'FLUX.2 Klein 9B (10 credits)', value: 'klein-9b' },
          { label: 'FLUX.2 Dev (20 credits)', value: 'dev' },
        ],
      },
    }),
    aspect_ratio: Property.StaticDropdown({
      displayName: 'Aspect Ratio',
      required: false,
      defaultValue: '1:1',
      options: {
        options: [
          { label: '1:1', value: '1:1' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:2', value: '3:2' },
        ],
      },
    }),
    transparent_background: Property.Checkbox({
      displayName: 'Transparent Background (+1 credit)',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    return sporkRequest(context.auth.secret_text, HttpMethod.POST, '/v1/image-generate', {
      prompt: context.propsValue.prompt,
      model: context.propsValue.model ?? 'klein-4b',
      aspect_ratio: context.propsValue.aspect_ratio ?? '1:1',
      transparent_background: Boolean(context.propsValue.transparent_background),
    });
  },
});
