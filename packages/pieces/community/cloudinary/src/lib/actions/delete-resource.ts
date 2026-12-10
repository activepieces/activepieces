import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { cloudinaryAuth } from '../common/auth';
import { resourceTypeDropdown, publicIdsDropdown, tagsDropdown } from '../common/props';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from '../common/client';

export const deleteResource = createAction({
  auth: cloudinaryAuth,
  name: 'deleteResource',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Resource',
  description: 'Permanently delete images, videos, or files from Cloudinary.',
  audience: 'human',
  aiMetadata: { description: 'Permanently deletes Cloudinary assets, selected either by a list of public IDs, by a tag, or by a public-ID prefix. Use to remove media from the account; this is a destructive bulk operation, so confirm the selection before calling. Not idempotent: it mutates account state and can also strip derived assets or invalidate the CDN cache.', idempotent: false },
  propertyGroups: [
    { key: 'mode', display: 'section', label: 'What to Delete', icon: 'trash', props: ['deletion_mode', 'mode_info', 'resource_type'] },
    { key: 'public_ids', display: 'section', label: 'By Public IDs', icon: 'file', props: ['public_ids_dropdown', 'public_ids_manual'] },
    { key: 'tag', display: 'section', label: 'By Tag', icon: 'tag', props: ['tag_dropdown', 'tag_manual'] },
    { key: 'prefix', display: 'section', label: 'By Prefix', icon: 'text', props: ['prefix'] },
  ],
  props: {
    deletion_mode: Property.StaticDropdown({
      displayName: 'Delete By',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Public IDs', value: 'public_ids', description: 'Pick or type', icon: 'file' },
          { label: 'Tag', value: 'tag', description: 'Has the tag', icon: 'tag' },
          { label: 'Prefix', value: 'prefix', description: 'Starts with', icon: 'text' },
        ],
      },
      defaultValue: 'public_ids',
    }),
    mode_info: Property.MarkDown({
      value: 'Only the section that matches Delete By is used.',
      variant: MarkdownVariant.INFO,
    }),
    resource_type: resourceTypeDropdown,
    public_ids_dropdown: publicIdsDropdown({
      displayName: 'Public IDs',
      description: 'Lists your 100 most recent assets of this type.',
    }),
    public_ids_manual: Property.LongText({
      displayName: 'Typed Public IDs',
      description: 'Comma-separated, up to 100. Used when none are picked above.',
      placeholder: 'image1, folder/image2',
      required: false,
    }),
    tag_dropdown: tagsDropdown,
    tag_manual: Property.ShortText({
      displayName: 'Typed Tag',
      description: 'Used when no tag is picked above.',
      placeholder: 'old-campaign',
      required: false,
    }),
    prefix: Property.ShortText({
      displayName: 'Starts With',
      description: 'Delete every asset whose public ID starts with this, up to 1,000.',
      placeholder: 'old-campaign/',
      required: false,
    }),
    type: Property.StaticDropdown({
      displayName: 'Delivery Type',
      description: 'Leave as Upload unless the assets are private. Not used with Tag.',
      advanced: true,
      required: false,
      options: {
        options: [
          { label: 'Upload', value: 'upload' },
          { label: 'Private', value: 'private' },
          { label: 'Authenticated', value: 'authenticated' },
        ],
      },
      defaultValue: 'upload',
    }),
    keep_original: Property.Checkbox({
      displayName: 'Keep Original',
      description: 'Delete only the generated versions and keep the original.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
    invalidate: Property.Checkbox({
      displayName: 'Invalidate CDN Cache',
      description: 'Also remove cached copies from the CDN; takes a few minutes.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const { 
      deletion_mode, 
      resource_type, 
      public_ids_dropdown,
      public_ids_manual, 
      tag_dropdown,
      tag_manual, 
      prefix, 
      type, 
      keep_original, 
      invalidate 
    } = propsValue;

    const FormData = (await import('form-data')).default;
    const form = new FormData();

    if (deletion_mode === 'tag') {
      const tag = (tag_dropdown as string) || tag_manual;
      if (!tag) {
        throw new Error('Please select or enter a tag for deletion.');
      }
      
      const path = `/resources/${resource_type}/tags/${encodeURIComponent(tag)}`;
      
      if (keep_original) form.append('keep_original', keep_original.toString());
      if (invalidate) form.append('invalidate', invalidate.toString());

      return await makeRequest(auth, HttpMethod.DELETE, path, form);
    } else if (deletion_mode === 'public_ids') {
      let ids: string[] = [];
      
      if (public_ids_dropdown && Array.isArray(public_ids_dropdown) && public_ids_dropdown.length > 0) {
        ids = public_ids_dropdown as string[];
      } else if (public_ids_manual) {
        ids = public_ids_manual.split(',').map(id => id.trim()).filter(id => id);
      }
      
      if (ids.length === 0) {
        throw new Error('Please select assets from dropdown or enter public IDs manually.');
      }
      
      ids.forEach(id => form.append('public_ids[]', id));
    } else if (deletion_mode === 'prefix' && prefix) {
      form.append('prefix', prefix);
    } else {
      throw new Error(`Please provide ${deletion_mode} for deletion.`);
    }

    // Add optional parameters
    if (keep_original) form.append('keep_original', keep_original.toString());
    if (invalidate) form.append('invalidate', invalidate.toString());

    // Use standard endpoint for public_ids and prefix modes
    const path = `/resources/${resource_type}/${type}`;

    return await makeRequest(auth, HttpMethod.DELETE, path, form);
  },
});
