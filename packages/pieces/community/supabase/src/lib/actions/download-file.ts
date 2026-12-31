import { createAction, Property } from '@activepieces/pieces-framework';
import { supabaseAuth } from '../auth';
import { supabaseClient } from '../common/client';
import { storagePath } from '../common/storage-path';
import { downloadFileActionOutputSchema } from '../output-schemas';

export const downloadFile = createAction({
    name: 'download_file',
    classification: 'READ',
    displayName: 'Download File',
    description: 'Downloads a file from a Storage bucket and returns its content as base64.',
    audience: 'both',
    aiMetadata: {
        description: 'Downloads a file from a Storage bucket by its path and returns its content as base64, along with its MIME type and size. Use when you need the actual file content rather than a link (for example, to read a small text/JSON file or pass an image on for processing). For large files, prefer Create Temporary File Link instead of loading the full content. Read-only and idempotent.',
        idempotent: true,
    },
    auth: supabaseAuth,
    props: {
        bucket: Property.ShortText({
            displayName: 'Bucket',
            description: "The bucket's name, as shown in Storage.",
            placeholder: 'avatars',
            required: true,
        }),
        path: Property.ShortText({
            displayName: 'File Path',
            description: "The file's path in the bucket, including its name.",
            placeholder: 'folder/report.pdf',
            required: true,
        }),
    },
    outputSchema: downloadFileActionOutputSchema,
    async run(context) {
        const { bucket, path } = context.propsValue;
        const { url, apiKey } = context.auth.props;
        const supabase = supabaseClient.create({ auth: { url, apiKey } });

        const { data, error } = await supabase.storage.from(bucket).download(storagePath.toRequestPath({ filePath: path }));

        if (error) {
            throw new Error(`Failed to download file: ${error.message}`);
        }

        const arrayBuffer = await data.arrayBuffer();
        const base64 = Buffer.from(arrayBuffer).toString('base64');

        return {
            base64,
            mimeType: data.type,
            size: data.size,
        };
    },
});
