import {
  createAction,
  InputPropertyMap,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { bannerbearAuth } from '../auth';
import {
  BannerbearApiVersion,
  bannerbearClient,
  RawTemplate,
  V2Modification,
} from '../common/client';
import { bannerbearProps } from '../common/props';
import { bannerbearOutputSchemas } from '../output-schemas';

export const bannerbearCreateImageAction = createAction({
  auth: bannerbearAuth,
  name: 'bannerbear_create_image',
  classification: 'WRITE',
  displayName: 'Create Image',
  description: 'Create image from Bannerbear template',
  audience: 'human',
  aiMetadata: {
    description:
      'Renders a new image (or PDF) from a Bannerbear template picked from a dropdown, with one input group per template layer. Agents should use Create Image from JSON instead. Each call submits a new render and uses a credit.',
    idempotent: false,
  },
  outputSchema: bannerbearOutputSchemas['createImage'],
  propertyGroups: [
    {
      key: 'template',
      display: 'section',
      label: 'Template',
      icon: 'file',
      props: ['template'],
    },
    {
      key: 'layers',
      display: 'section',
      label: 'Layers',
      icon: 'sliders',
      props: ['layers_note', 'modifications'],
    },
    {
      key: 'output',
      display: 'section',
      label: 'Output',
      icon: 'file',
      props: ['transparent', 'render_pdf', 'wait_for_completion'],
    },
  ],
  props: {
    template: bannerbearProps.template({ required: true }),
    template_version: Property.Number({
      displayName: 'Template Version',
      description: 'Render a specific template version. Leave empty for latest.',
      required: false,
      advanced: true,
    }),
    layers_note: Property.MarkDown({
      value:
        "Pick a template to see its layers here. Empty text and number fields keep the template's value.",
      variant: MarkdownVariant.INFO,
    }),
    modifications: Property.DynamicProperties({
      auth: bannerbearAuth,
      displayName: 'Layer Modifications',
      description: 'Values for each template layer. Empty fields are skipped.',
      required: true,
      refreshers: ['template'],
      props: async ({ auth, template }) => {
        const templateUid = bannerbearClient.readTemplateUid(template);
        if (!auth || !templateUid) return {};
        const apiKey = auth.secret_text;
        const raw = await bannerbearClient.request<RawTemplate>({
          apiKey,
          method: HttpMethod.GET,
          path: bannerbearClient.templatePath({ apiKey, uid: templateUid }),
        });
        const normalized = bannerbearClient.normalizeTemplate(raw);
        const version = bannerbearClient.getVersion(apiKey);
        const fields: InputPropertyMap = {};
        for (const layer of normalized.layers) {
          if (!layer.name) continue;
          for (const field of fieldsForLayer({
            type: layer.type,
            version,
          })) {
            fields[`${layer.name}${SEPARATOR}${field.key}`] = buildFieldProp({
              layerName: layer.name,
              field,
            });
          }
        }
        return fields;
      },
    }),
    transparent: Property.Checkbox({
      displayName: 'Transparent Background',
      description: 'Render a PNG with a transparent background.',
      required: false,
    }),
    render_pdf: Property.Checkbox({
      displayName: 'Render a PDF',
      description: 'Also render a PDF. With a V2 key this costs 3 times the quota.',
      required: false,
    }),
    metadata: Property.LongText({
      displayName: 'Metadata',
      description: 'Any text to store with the image.',
      placeholder: 'e.g. a record ID',
      required: false,
      advanced: true,
    }),
    wait_for_completion: bannerbearProps.waitForCompletion,
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const templateUid = bannerbearClient.readTemplateUid(propsValue.template);
    if (!templateUid) {
      throw new Error('Please select a template.');
    }
    const templateVersion = toOptionalInteger(propsValue.template_version);
    const body = bannerbearClient.buildImageRequest({
      apiKey,
      templateUid,
      modifications: toModifications(propsValue.modifications ?? {}),
      transparent: propsValue.transparent,
      renderPdf: propsValue.render_pdf,
      metadata: propsValue.metadata,
      templateVersion,
    });
    return bannerbearClient.createImageAndWait({
      apiKey,
      body,
      wait: propsValue.wait_for_completion !== false,
    });
  },
});

function toModifications(values: Record<string, unknown>): V2Modification[] {
  const legacyName = values['name'];
  if (typeof legacyName === 'string' && legacyName.trim() !== '') {
    return [cleanLegacy(values)];
  }
  const byLayer = new Map<string, V2Modification>();
  for (const [key, value] of Object.entries(values)) {
    const index = key.lastIndexOf(SEPARATOR);
    if (index < 0 || isEmptyValue(value)) {
      continue;
    }
    const layer = key.slice(0, index);
    const field = key.slice(index + SEPARATOR.length);
    const current = byLayer.get(layer) ?? { name: layer };
    byLayer.set(layer, { ...current, [field]: coerceField({ field, value }) });
  }
  return Array.from(byLayer.values());
}

function cleanLegacy(values: Record<string, unknown>): V2Modification {
  const result: V2Modification = {};
  for (const [key, value] of Object.entries(values)) {
    if (isEmptyValue(value)) continue;
    result[key] = coerceField({ field: key, value });
  }
  return result;
}

function coerceField({
  field,
  value,
}: {
  field: string;
  value: unknown;
}): unknown {
  if (NUMBER_FIELDS.includes(field)) {
    const n = Number(value);
    if (!Number.isFinite(n)) {
      throw new Error(`"${field}" must be a number, got "${String(value)}".`);
    }
    return n;
  }
  if (field === 'gradient' && typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        throw new Error('Gradient must be a list like ["#000","#FFF"].');
      }
    }
    return trimmed.split(',').map((c) => c.trim()).filter((c) => c !== '');
  }
  return value;
}

function toOptionalInteger(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error('Template Version must be a whole number of 1 or more.');
  }
  return n;
}

function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

function fieldsForLayer({
  type,
  version,
}: {
  type: string;
  version: BannerbearApiVersion;
}): LayerField[] {
  const result: LayerField[] = [];
  const keys = new Set<string>();
  const fields = [...(LAYER_FIELDS[type] ?? []), ...COMMON_FIELDS];
  const offered = version === 'v5' ? toV5Fields({ type, fields }) : fields;
  for (const field of offered) {
    if (keys.has(field.key)) continue;
    keys.add(field.key);
    result.push(field);
  }
  return result;
}

function toV5Fields({
  type,
  fields,
}: {
  type: string;
  fields: LayerField[];
}): LayerField[] {
  return fields
    .map((field) =>
      field.key === 'color' && type !== 'text' ? BACKGROUND_FIELD : field
    )
    .filter(
      (field) =>
        !V5_UNSUPPORTED_FIELDS.includes(field.key) &&
        (field.key !== 'target' || type === 'qr_code')
    );
}

function buildFieldProp({
  layerName,
  field,
}: {
  layerName: string;
  field: LayerField;
}) {
  const options = {
    displayName: `${layerName}: ${field.label}`,
    description: field.description,
    required: false,
  };
  if (field.kind === 'checkbox') return Property.Checkbox(options);
  if (field.kind === 'number') return Property.Number(options);
  return Property.ShortText({ ...options, placeholder: field.placeholder });
}

const SEPARATOR = '::';

const NUMBER_FIELDS = ['rating', 'border_width', 'shift_x', 'shift_y'];

const V5_UNSUPPORTED_FIELDS = [
  'effect',
  'gradient',
  'shift_x',
  'shift_y',
  'anchor_x',
  'anchor_y',
  'disable_face_detect',
  'disable_smart_crop',
];

const BACKGROUND_FIELD: LayerField = { key: 'background', label: 'Background', description: 'Hex color.', placeholder: '#000000' };

const COMMON_FIELDS: LayerField[] = [
  { key: 'color', label: 'Color', description: 'Hex color.', placeholder: '#FF0000' },
  { key: 'gradient', label: 'Gradient', description: 'Two or more hex colors, separated by commas.', placeholder: '#000000, #FFFFFF' },
  { key: 'border_width', label: 'Border Width', description: 'Width of the layer border.', kind: 'number' },
  { key: 'border_color', label: 'Border Color', description: 'Hex color.', placeholder: '#FF0000' },
  { key: 'shift_x', label: 'Shift X', description: 'Move the layer along the x axis (pixels).', kind: 'number' },
  { key: 'shift_y', label: 'Shift Y', description: 'Move the layer along the y axis (pixels).', kind: 'number' },
  { key: 'target', label: 'Link Target', description: 'Link opened by clicking this layer in the PDF.', placeholder: 'https://example.com' },
  { key: 'hide', label: 'Hide', description: 'Hide this layer.', kind: 'checkbox' },
];

const TEXT_FIELDS: LayerField[] = [
  { key: 'text', label: 'Text', description: 'Replacement text.' },
  { key: 'color', label: 'Text Color', description: 'Hex color.', placeholder: '#FF0000' },
  BACKGROUND_FIELD,
  { key: 'font_family', label: 'Font', description: 'Font family name.', placeholder: 'Roboto' },
  { key: 'text_align_h', label: 'Horizontal Align', description: 'left, center or right.' },
  { key: 'text_align_v', label: 'Vertical Align', description: 'top, center or bottom.' },
  { key: 'font_family_2', label: 'Secondary Font', description: 'Secondary font family name.', placeholder: 'Open Sans' },
  { key: 'color_2', label: 'Secondary Text Color', description: 'Hex color for the secondary font.', placeholder: '#FF0000' },
];

const IMAGE_FIELDS: LayerField[] = [
  { key: 'image_url', label: 'Image URL', description: 'Public URL of the image.', placeholder: 'https://example.com/photo.png' },
  { key: 'effect', label: 'Effect', description: 'Name of a Bannerbear image effect.', placeholder: 'Grayscale' },
  { key: 'anchor_x', label: 'Anchor X', description: 'left, center or right.' },
  { key: 'anchor_y', label: 'Anchor Y', description: 'top, center or bottom.' },
  { key: 'fill_type', label: 'Fill Type', description: 'fill or fit.' },
  { key: 'disable_face_detect', label: 'Disable Face Detect', description: 'Turn off face detection for this render.', kind: 'checkbox' },
  { key: 'disable_smart_crop', label: 'Disable Smart Crop', description: 'Turn off smart crop for this render.', kind: 'checkbox' },
];

const LAYER_FIELDS: Record<string, LayerField[]> = {
  text: TEXT_FIELDS,
  image: IMAGE_FIELDS,
  rectangle_image_container: IMAGE_FIELDS,
  circle_image_container: IMAGE_FIELDS,
  rating: [
    { key: 'rating', label: 'Rating', description: 'Number from 0 to 100.', kind: 'number' },
  ],
  chart: [
    { key: 'chart_data', label: 'Chart Data', description: 'Numbers separated by commas.', placeholder: '10,20,30' },
  ],
  bar_code: [
    { key: 'bar_code_data', label: 'Bar Code Data', description: 'Text to encode as a bar code.' },
  ],
  qr_code: [
    { key: 'target', label: 'QR Code Target', description: 'URL or text to encode in the QR code.', placeholder: 'https://example.com' },
  ],
};

type LayerField = {
  key: string;
  label: string;
  description: string;
  placeholder?: string;
  kind?: 'text' | 'number' | 'checkbox';
};
