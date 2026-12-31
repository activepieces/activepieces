import { supabaseAuth } from '../auth';
import { supabaseClient } from '../common/client';
import { storagePath } from '../common/storage-path';
import { Property, createAction } from '@activepieces/pieces-framework';
import { uploadFileActionOutputSchema } from '../output-schemas';

export const uploadFile = createAction({
  auth: supabaseAuth,
  name: 'upload-file',
  classification: 'WRITE',
  displayName: 'Upload File',
  description: 'Uploads a file to a Storage bucket. If the bucket is private, use Create Temporary File Link to share the file.',
  audience: 'both',
  aiMetadata: { description: 'Uploads a file (provided as base64 or a URL) to a Supabase Storage bucket at a given path, then returns its path and public URL. The public URL only opens when the bucket is public: for a private bucket, pass the returned path to Create Temporary File Link. The path cannot contain # or %. Use to persist binary content (images, documents, exports) in object storage rather than a database table. Not idempotent: each call writes the object and will error if the path already exists in the bucket.', idempotent: false },
  props: {
    bucket: Property.ShortText({
      displayName: 'Bucket',
      description: "The bucket's name, as shown in Storage.",
      placeholder: 'avatars',
      required: true,
    }),
    filePath: Property.ShortText({
      displayName: 'File Path',
      description: 'Where to save it in the bucket, including the file name. # and % are not allowed.',
      placeholder: 'folder/report.pdf',
      required: true,
    }),
    file: Property.File({
      displayName: 'File',
      description: 'A file from an earlier step, or a URL to download.',
      required: true,
    }),
  },
  outputSchema: uploadFileActionOutputSchema,
  async run(context) {
    const { url, apiKey } = context.auth.props;
    const { file, filePath, bucket } = context.propsValue;
    storagePath.assertUploadable({ filePath });
    const path = storagePath.clean({ filePath });
    const bucketApi = supabaseClient.create({ auth: { url, apiKey } }).storage.from(bucket);
    const { error } = await bucketApi.upload(
      storagePath.toRequestPath({ filePath: path }),
      Uint8Array.from(Buffer.from(file.base64, 'base64')),
      { contentType: storagePath.contentType({ filename: file.filename, extension: file.extension, filePath: path }) }
    );
    if (error) {
      throw new Error(error.message);
    }
    return {
      publicUrl: storagePath.toPublicUrl({ publicUrl: bucketApi.getPublicUrl(path).data.publicUrl }),
      path,
    };
  },
});
