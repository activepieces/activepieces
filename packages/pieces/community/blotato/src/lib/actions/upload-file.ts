import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall, requireHttpsUrl } from '../common/client';

function resolveFilename(
  overrideName: string | undefined,
  fileName: string,
  extension?: string,
): string {
  const candidate = (overrideName?.trim() || fileName?.trim() || '').trim();
  if (candidate && /^[^/\\\x00-\x1f]+\.[a-z0-9]+$/i.test(candidate)) {
    return candidate;
  }
  const cleanExt = extension?.replace(/^\./, '').trim();
  if (
    candidate &&
    cleanExt &&
    /^[^/\\\x00-\x1f]+$/.test(candidate) &&
    /^[a-z0-9]+$/i.test(cleanExt)
  ) {
    return `${candidate}.${cleanExt}`;
  }
  throw new Error(
    'Provide a filename with an extension, such as cover.jpg or clip.mp4.',
  );
}

function resolveContentType(filename: string, overrideType?: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const detected = Object.prototype.hasOwnProperty.call(MIME_BY_EXTENSION, ext)
    ? MIME_BY_EXTENSION[ext]
    : '';
  const contentType = (
    overrideType?.trim() ||
    detected ||
    'application/octet-stream'
  ).trim();
  if (!/^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/i.test(contentType)) {
    throw new Error(
      'Enter a valid MIME type such as image/jpeg or video/mp4.',
    );
  }
  return contentType;
}

export const uploadFile = createAction({
  auth: blotatoAuth,
  name: 'upload_file',
  classification: 'WRITE',
  displayName: 'Upload File',
  description:
    'Upload a binary image, video, or PDF file to Blotato and return a hosted media URL for posts.',
  audience: 'both',
  aiMetadata: {
    description:
      'Requests a presigned upload URL from Blotato, uploads a binary file from an earlier step, and returns a hosted Blotato media URL ready to pass into Create Post. Not idempotent.',
    idempotent: false,
  },
  props: {
    file: Property.File({
      displayName: 'File',
      description: 'The image, video, or PDF file from a previous step.',
      required: true,
    }),
    filename: Property.ShortText({
      displayName: 'Filename Override',
      description:
        'Optional filename with extension (e.g. cover.jpg). Defaults to the incoming file name.',
      required: false,
    }),
    contentType: Property.ShortText({
      displayName: 'Content Type',
      description:
        'Optional MIME type (e.g. image/jpeg or video/mp4). Inferred from the filename extension when empty.',
      required: false,
    }),
  },
  async run(context) {
    const {
      file,
      filename: filenameOverride,
      contentType: contentTypeOverride,
    } = context.propsValue;

    if (!file?.data || file.data.length === 0) {
      throw new Error('Provide a non-empty file to upload.');
    }
    if (file.data.length > MAX_UPLOAD_BYTES) {
      throw new Error('File exceeds the 120 MB upload limit.');
    }

    const filename = resolveFilename(
      filenameOverride,
      file.filename,
      file.extension,
    );
    const contentType = resolveContentType(filename, contentTypeOverride);

    const initResponse = await blotatoApiCall<{
      presignedUrl?: string;
      publicUrl?: string;
    }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/media/uploads',
      body: { filename },
    });

    const presignedUrl = requireHttpsUrl(
      initResponse.body?.presignedUrl,
      'Blotato did not return a valid HTTPS presigned upload URL.',
    );
    const publicUrl = requireHttpsUrl(
      initResponse.body?.publicUrl,
      'Blotato did not return a valid HTTPS media URL.',
    );

    await httpClient.sendRequest({
      method: HttpMethod.PUT,
      url: presignedUrl,
      headers: {
        'Content-Type': contentType,
      },
      body: file.data,
      followRedirects: false,
    });

    return {
      id: publicUrl,
      url: publicUrl,
    };
  },
});

const MAX_UPLOAD_BYTES = 120 * 1024 * 1024;

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  avif: 'image/avif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  webm: 'video/webm',
  pdf: 'application/pdf',
};
