import { createAction, Property } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsProps } from '../common/props';
import { totalcmsShape } from '../common/shape';
import { totalcmsUpload } from '../common/upload';
import { totalcmsOutputSchemas } from '../output-schemas';

export const saveDepotAction = createAction({
  name: 'save_depot',
  classification: 'WRITE',
  auth: cmsAuth,
  displayName: 'Add File to Depot',
  description: 'Adds a file to a depot (file library) object.',
  audience: 'both',
  aiMetadata: {
    description:
      'Adds one file (file or public URL) to a Total CMS depot object, optionally inside a folder, creating the object if the ID is new. Each call adds another file, so retries add duplicates.',
    idempotent: false,
  },
  props: {
    collection: totalcmsProps.collectionForSchema({ schema: 'depot', label: 'Depot', width: 'half' }),
    object_id: totalcmsProps.objectIdText({ description: 'A new ID creates the object.', placeholder: 'downloads', width: 'half' }),
    ...totalcmsUpload.fileProps({ fileLabel: 'File', urlPlaceholder: 'https://example.com/report.pdf' }),
    folder: Property.ShortText({
      displayName: 'Folder',
      description: 'Optional folder path inside the depot.',
      placeholder: '2026/reports',
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'target', display: 'section', label: 'Object to Save', icon: 'inbox', props: ['collection', 'object_id'] },
    { key: 'file', display: 'section', label: 'File to Upload', icon: 'paperclip', props: ['file', 'file_url', 'folder'] },
  ],
  outputSchema: totalcmsOutputSchemas.depot,
  async run(context) {
    const collection = totalcmsShape.requireId({ value: context.propsValue.collection, label: 'Collection ID' });
    const id = totalcmsShape.requireId({ value: context.propsValue.object_id, label: 'Object ID' });
    const result = await totalcmsUpload.save({
      auth: context.auth,
      collection,
      id,
      property: 'depot',
      file: context.propsValue.file,
      fileUrl: context.propsValue.file_url,
      folder: context.propsValue.folder ?? undefined,
      multiple: false,
    });
    return totalcmsShape.typed({ collection, object: result.object });
  },
});
