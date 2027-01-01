import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { iloveapiAuth } from '../common/auth';
import { iloveSchemas } from '../common/schemas';
import { fileToUploadInput, regionOf, sharedProps, webhookOf } from '../common/props';
import { runAndStoreResult } from '../common/runner';
import { UploadInput } from '../common/client';

export const watermarkPdfAction = createAction({
  auth: iloveapiAuth,
  name: 'watermark_pdf',
  classification: 'READ',
  displayName: 'Watermark PDF',
  description: 'Stamp a text or image watermark across pages of a PDF.',
  audience: 'both',
  outputSchema: iloveSchemas.toolResult,
  aiMetadata: {
    description:
      'Overlay a watermark onto chosen pages of a PDF. Pick "text" mode to stamp a string (with font, color, rotation, transparency, mosaic, and layer controls) or "image" mode to stamp a supplied JPG/PNG; the matching text or image input is required for the selected mode. Each run writes a new watermarked file rather than reusing a previous result.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Source',
      icon: 'file',
      props: ['file', 'pages'],
    },
    {
      key: 'watermark',
      display: 'section',
      label: 'Watermark',
      icon: 'text',
      props: ['mode', 'info', 'text', 'image'],
    },
    {
      key: 'placement',
      display: 'section',
      label: 'Placement',
      icon: 'sliders',
      props: ['vertical_position', 'horizontal_position', 'rotation', 'transparency', 'layer', 'mosaic'],
    },
    {
      key: 'style',
      display: 'section',
      label: 'Text style',
      icon: 'type',
      props: ['font_family', 'font_style', 'font_size', 'font_color'],
    },
    {
      key: 'result',
      display: 'section',
      label: 'Result',
      icon: 'file',
      props: ['output_filename'],
    },
  ],
  props: {
    file: Property.File({
      displayName: 'PDF File',
      required: true,
    }),
    pages: Property.ShortText({
      displayName: 'Pages',
      description: 'Use all, or pages and ranges such as 1-3,5.',
      required: false,
      defaultValue: 'all',
    }),
    mode: Property.StaticDropdown({
      displayName: 'Watermark Type',
      required: true,
      defaultValue: 'text',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Text', value: 'text', description: 'Your own words' },
          { label: 'Image', value: 'image', description: 'A logo or picture' },
        ],
      },
    }),
    info: Property.MarkDown({
      value: 'Text needs a watermark text, Image needs a watermark image. The text style is only used for Text.',
      variant: MarkdownVariant.INFO,
    }),
    text: Property.ShortText({
      displayName: 'Watermark Text',
      placeholder: 'CONFIDENTIAL',
      required: false,
    }),
    image: Property.File({
      displayName: 'Watermark Image',
      description: 'JPG or PNG, up to 1 MB.',
      required: false,
    }),
    vertical_position: Property.StaticDropdown({
      displayName: 'Vertical',
      width: 'half',
      required: false,
      defaultValue: 'middle',
      options: {
        disabled: false,
        options: [
          { label: 'Top', value: 'top' },
          { label: 'Middle', value: 'middle' },
          { label: 'Bottom', value: 'bottom' },
        ],
      },
    }),
    horizontal_position: Property.StaticDropdown({
      displayName: 'Horizontal',
      width: 'half',
      required: false,
      defaultValue: 'center',
      options: {
        disabled: false,
        options: [
          { label: 'Left', value: 'left' },
          { label: 'Center', value: 'center' },
          { label: 'Right', value: 'right' },
        ],
      },
    }),
    rotation: Property.Number({
      displayName: 'Rotation',
      width: 'half',
      description: 'In degrees, 0 to 360.',
      required: false,
      defaultValue: 0,
    }),
    transparency: Property.Number({
      displayName: 'Opacity',
      width: 'half',
      description: '1 (faint) to 100 (solid). 0 or empty means solid.',
      required: false,
      defaultValue: 100,
    }),
    layer: Property.StaticDropdown({
      displayName: 'Layer',
      description: 'Place the watermark above or below the page content.',
      required: false,
      defaultValue: 'above',
      options: {
        disabled: false,
        options: [
          { label: 'Above content', value: 'above' },
          { label: 'Below content', value: 'below' },
        ],
      },
    }),
    mosaic: Property.Checkbox({
      displayName: 'Repeat Watermark',
      description: 'Shows it 9 times in a 3 by 3 grid, ignoring the position.',
      required: false,
      defaultValue: false,
    }),
    font_family: Property.StaticDropdown({
      displayName: 'Font',
      required: false,
      defaultValue: 'Arial',
      options: {
        disabled: false,
        options: [
          { label: 'Arial', value: 'Arial' },
          { label: 'Arial Unicode MS', value: 'Arial Unicode MS' },
          { label: 'Verdana', value: 'Verdana' },
          { label: 'Courier', value: 'Courier' },
          { label: 'Times New Roman', value: 'Times New Roman' },
          { label: 'Comic Sans MS', value: 'Comic Sans MS' },
          { label: 'WenQuanYi Zen Hei', value: 'WenQuanYi Zen Hei' },
          { label: 'Lohit Marathi', value: 'Lohit Marathi' },
        ],
      },
    }),
    font_style: Property.StaticDropdown({
      displayName: 'Font Style',
      required: false,
      defaultValue: '',
      options: {
        disabled: false,
        options: [
          { label: 'Regular', value: '' },
          { label: 'Bold', value: 'Bold' },
          { label: 'Italic', value: 'Italic' },
        ],
      },
    }),
    font_size: Property.Number({
      displayName: 'Font Size',
      width: 'half',
      description: 'In pixels.',
      required: false,
      defaultValue: 14,
    }),
    font_color: Property.ShortText({
      displayName: 'Font Color',
      width: 'half',
      description: 'Hex code, such as #000000.',
      required: false,
      defaultValue: '#000000',
    }),
    ...sharedProps,
  },
  async run(context) {
    const {
      file,
      mode,
      text,
      image,
      pages,
      vertical_position,
      horizontal_position,
      rotation,
      transparency,
      mosaic,
      layer,
      font_family,
      font_size,
      font_color,
      font_style,
      output_filename,
      packaged_filename,
    } = context.propsValue;

    if (mode === 'text' && !text) {
      throw new Error('"Watermark Text" is required when the watermark type is "Text".');
    }
    if (mode === 'image' && !image) {
      throw new Error(
        '"Watermark Image" is required when the watermark type is "Image".'
      );
    }
    if (rotation !== undefined && rotation !== null && (rotation < 0 || rotation > 360)) {
      throw new Error('Rotation must be between 0 and 360 degrees.');
    }
    if (transparency !== undefined && transparency !== null && (transparency < 0 || transparency > 100)) {
      throw new Error('Opacity must be between 0 and 100.');
    }

    const baseOptions: Record<string, unknown> = {
      mode,
      pages: pages ?? 'all',
      vertical_position: vertical_position ?? 'middle',
      horizontal_position: horizontal_position ?? 'center',
      rotation: rotation ?? 0,
      transparency: transparency || 100,
      mosaic: mosaic ?? false,
      layer: layer ?? 'above',
    };

    if (mode === 'text') {
      baseOptions['text'] = text;
      baseOptions['font_family'] = font_family ?? 'Arial';
      baseOptions['font_size'] = font_size ?? 14;
      baseOptions['font_color'] = font_color ?? '#000000';
      if (font_style) baseOptions['font_style'] = font_style;
    }

    const extraUploads: UploadInput[] | undefined =
      mode === 'image' ? [fileToUploadInput({ file: image, label: 'Watermark Image' })] : undefined;

    return await runAndStoreResult({
      auth: context.auth.secret_text,
      region: regionOf(context.propsValue.region),
      webhook: webhookOf(context.propsValue.webhook_url),
      files: context.files,
      tool: 'watermark',
      uploads: [fileToUploadInput({ file: file })],
      extraUploads,
      options: (extras) => {
        if (mode === 'image') {
          return { ...baseOptions, image: extras[0] };
        }
        return baseOptions;
      },
      output_filename,
      packaged_filename,
    });
  },
});
