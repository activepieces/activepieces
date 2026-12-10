import { createAction, Property } from '@activepieces/pieces-framework';
import { cloudinaryAuth } from '../common/auth';
import { resourceTypeDropdown, publicIdsDropdown } from '../common/props';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { transformresourceOutputSchema } from '../output-schemas';

export const transformResource = createAction({
  auth: cloudinaryAuth,
  name: 'transformResource',
  outputSchema: transformresourceOutputSchema,
  classification: 'READ',
  displayName: 'Transform Resource',
  description: 'Apply transformations (resize, crop, watermark, etc.) to an asset and generate a new URL.',
  audience: 'both',
  aiMetadata: { description: 'Builds a Cloudinary delivery URL for an existing asset with the requested transformations (resize, crop, format, quality, border, rotation, raw string, etc.), and optionally pre-warms the rendered derivative with a HEAD request. Use to produce a transformed image/video link for a known public ID. Idempotent: the same inputs always yield the same URL and no asset is mutated.', idempotent: true },
  propertyGroups: [
    { key: 'asset', display: 'section', label: 'Asset', icon: 'file', props: ['resource_type', 'public_ids_dropdown', 'public_id_manual'] },
    { key: 'resize', display: 'section', label: 'Resize', icon: 'sliders', props: ['width', 'height', 'crop_mode', 'gravity'] },
    { key: 'output', display: 'section', label: 'Output', icon: 'type', props: ['format', 'quality'] },
    { key: 'style', display: 'section', label: 'Style', icon: 'sliders', props: ['border', 'radius', 'opacity', 'rotation'] },
  ],
  props: {
    resource_type: resourceTypeDropdown,
    public_ids_dropdown: publicIdsDropdown({
      displayName: 'Public ID',
      description: 'Lists your 100 most recent assets; only the first pick is used.',
    }),
    public_id_manual: Property.ShortText({
      displayName: 'Typed Public ID',
      description: 'Used when nothing is picked above.',
      placeholder: 'folder/image-name',
      required: false,
    }),
    
    width: Property.Number({
      displayName: 'Width',
      description: 'Target width in pixels.',
      width: 'half',
      required: false,
    }),
    height: Property.Number({
      displayName: 'Height', 
      description: 'Target height in pixels.',
      width: 'half',
      required: false,
    }),
    crop_mode: Property.StaticDropdown({
      displayName: 'Crop Mode',
      description: 'How to fit the asset when the aspect ratio changes.',
      required: false,
      options: {
        options: [
          { label: 'Scale (fit within bounds)', value: 'scale' },
          { label: 'Fill (crop to exact size)', value: 'fill' },
          { label: 'Fit (pad to exact size)', value: 'fit' },
          { label: 'Crop (exact size, smart cropping)', value: 'crop' },
          { label: 'Thumb (face-aware cropping)', value: 'thumb' },
          { label: 'Limit (only scale down)', value: 'limit' },
        ],
      },
    }),
    gravity: Property.StaticDropdown({
      displayName: 'Gravity',
      description: 'Which part of the asset to keep when cropping.',
      required: false,
      options: {
        options: [
          { label: 'Auto (smart cropping)', value: 'auto' },
          { label: 'Face detection', value: 'face' },
          { label: 'Center', value: 'center' },
          { label: 'North (top)', value: 'north' },
          { label: 'South (bottom)', value: 'south' },
          { label: 'East (right)', value: 'east' },
          { label: 'West (left)', value: 'west' },
          { label: 'Northwest (top-left)', value: 'north_west' },
          { label: 'Northeast (top-right)', value: 'north_east' },
          { label: 'Southwest (bottom-left)', value: 'south_west' },
          { label: 'Southeast (bottom-right)', value: 'south_east' },
        ],
      },
    }),
    
    format: Property.StaticDropdown({
      displayName: 'Output Format',
      description: 'Leave empty to keep the original format.',
      required: false,
      options: {
        options: [
          { label: 'Auto (best format for browser)', value: 'auto' },
          { label: 'JPEG', value: 'jpg' },
          { label: 'PNG', value: 'png' },
          { label: 'WebP', value: 'webp' },
          { label: 'AVIF', value: 'avif' },
          { label: 'GIF', value: 'gif' },
          { label: 'SVG', value: 'svg' },
        ],
      },
    }),
    quality: Property.StaticDropdown({
      displayName: 'Quality',
      description: 'Compression level. Auto picks the best for the format.',
      required: false,
      options: {
        options: [
          { label: 'Auto (optimal for format)', value: 'auto' },
          { label: 'High (90)', value: '90' },
          { label: 'Good (80)', value: '80' },
          { label: 'Medium (70)', value: '70' },
          { label: 'Low (50)', value: '50' },
        ],
      },
    }),
    
    border: Property.ShortText({
      displayName: 'Border',
      description: 'Width, style and color joined by underscores.',
      placeholder: '5px_solid_blue',
      required: false,
    }),
    radius: Property.StaticDropdown({
      displayName: 'Border Radius',
      description: 'Round the corners, or pick Circle for a round crop.',
      required: false,
      options: {
        options: [
          { label: 'Slight rounding (10px)', value: '10' },
          { label: 'Rounded corners (20px)', value: '20' },
          { label: 'Very rounded (50px)', value: '50' },
          { label: 'Circle', value: 'max' },
        ],
      },
    }),
    opacity: Property.Number({
      displayName: 'Opacity',
      description: '0 is invisible, 100 is solid.',
      width: 'half',
      required: false,
    }),
    rotation: Property.Number({
      displayName: 'Rotation',
      description: 'Degrees clockwise, 0 to 360.',
      width: 'half',
      required: false,
    }),
    
    raw_transformation: Property.LongText({
      displayName: 'Raw Transformation',
      description: 'A Cloudinary transformation string, applied after the settings above.',
      placeholder: 'c_fill,w_300,h_200/e_sepia',
      advanced: true,
      required: false,
    }),
    
    generate_url_only: Property.Checkbox({
      displayName: 'Generate URL Only',
      description: 'Turn off to also render the file now, so the first view is fast.',
      advanced: true,
      required: false,
      defaultValue: true,
    }),
  },
  async run({ auth, propsValue }) {
    const {
      resource_type,
      public_ids_dropdown, 
      public_id_manual,
      width,
      height,
      crop_mode,
      gravity,
      format,
      quality,
      border,
      radius,
      opacity,
      rotation,
      raw_transformation,
      generate_url_only
    } = propsValue;

    let public_id: string;
    if (Array.isArray(public_ids_dropdown) && public_ids_dropdown.length > 0) {
      public_id = public_ids_dropdown[0] as string;
    } else if (public_id_manual) {
      public_id = public_id_manual;
    } else {
      throw new Error('Please select an asset from dropdown or enter a public ID manually.');
    }

    const cloud_name = auth.props.cloud_name.trim();
    
    const transformations: string[] = [];
    
    const basicParams: string[] = [];
    if (width) basicParams.push(`w_${width}`);
    if (height) basicParams.push(`h_${height}`);
    if (crop_mode) basicParams.push(`c_${crop_mode}`);
    if (gravity) basicParams.push(`g_${gravity}`);
    
    if (basicParams.length > 0) {
      transformations.push(basicParams.join(','));
    }
    
    if (format) transformations.push(`f_${format}`);
    if (quality) transformations.push(`q_${quality}`);
    
    if (border) transformations.push(`bo_${border}`);
    if (radius) transformations.push(`r_${radius}`);
    if (opacity !== undefined && opacity !== null) transformations.push(`o_${opacity}`);
    if (rotation !== undefined && rotation !== null) transformations.push(`a_${rotation}`);
    
    if (raw_transformation) {
      transformations.push(raw_transformation);
    }
    
    const transformationString = transformations.length > 0 ? transformations.join('/') + '/' : '';
    const transformationUrl = `https://res.cloudinary.com/${cloud_name}/${resource_type}/upload/${transformationString}${public_id}`;
    
    let finalUrl = transformationUrl;
    if (format && format !== 'auto') {
      finalUrl = `${transformationUrl}.${format === 'jpg' ? 'jpg' : format}`;
    }
    
    const result: any = {
      transformation_url: finalUrl,
      public_id: public_id,
      resource_type: resource_type,
      applied_transformations: transformations,
      cloud_name: cloud_name,
    };
    
    if (!generate_url_only) {
      try {
        const response = await httpClient.sendRequest({
          method: HttpMethod.HEAD,
          url: finalUrl,
        });
        result.transformation_triggered = response.status >= 200 && response.status < 300;
        result.status_code = response.status;
      } catch (error) {
        result.transformation_triggered = false;
        result.error = 'Failed to trigger transformation generation';
      }
    }
    
    return result;
  },
});
