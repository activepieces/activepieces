import { Readable } from 'node:stream';
import { FilesService } from '@activepieces/pieces-framework';
import { drive as googleDrive } from '@googleapis/drive';
import {
  GoogleDriveAuthValue,
  createGoogleClient,
  getAccessToken,
} from '../auth';
import { driveError } from './drive-error';
import { fileNaming } from './file-name';

export async function downloadFileFromDrive({
  auth,
  files,
  fileId,
  fileName,
  signal,
}: {
  auth: GoogleDriveAuthValue;
  files: FilesService;
  fileId: string;
  fileName: string | undefined;
  signal?: AbortSignal;
}): Promise<string> {
  const source = await resolveSource({ auth, fileId, signal });
  const exportMimeType = GOOGLE_EXPORT_TYPES[source.mimeType];
  const encodedId = encodeURIComponent(source.fileId);
  const url = exportMimeType
    ? `https://www.googleapis.com/drive/v3/files/${encodedId}/export?mimeType=${encodeURIComponent(
        exportMimeType
      )}&supportsAllDrives=true`
    : `https://www.googleapis.com/drive/v3/files/${encodedId}?alt=media&supportsAllDrives=true`;
  return googledlCall({
    url,
    auth,
    files,
    fileName: downloadName({
      fileId,
      fileName,
      source,
      exportMimeType,
    }),
    signal,
  });
}

async function resolveSource({
  auth,
  fileId,
  signal,
}: {
  auth: GoogleDriveAuthValue;
  fileId: string;
  signal: AbortSignal | undefined;
}): Promise<DownloadSource> {
  const item = await lookUpItem({ auth, fileId, signal });
  if (item.mimeType !== SHORTCUT_MIME_TYPE) {
    return item;
  }
  if (!item.targetId) {
    throw new Error(
      `Google Drive could not read file ${fileId}: the shortcut has no target.`
    );
  }
  const target = await lookUpItem({ auth, fileId: item.targetId, signal });
  if (target.mimeType === FOLDER_MIME_TYPE) {
    throw new Error(
      `The shortcut ${fileId} points to a folder. Only files can be downloaded.`
    );
  }
  return target;
}

async function lookUpItem({
  auth,
  fileId,
  signal,
}: {
  auth: GoogleDriveAuthValue;
  fileId: string;
  signal: AbortSignal | undefined;
}): Promise<DownloadSource & { targetId: string | undefined }> {
  const drive = googleDrive({
    version: 'v3',
    auth: await createGoogleClient(auth),
  });
  const response = await drive.files
    .get(
      {
        fileId,
        fields: 'mimeType, name, shortcutDetails',
        supportsAllDrives: true,
      },
      { signal }
    )
    .catch((error: unknown) => {
      throw new Error(
        `Google Drive could not read file ${fileId}: ${driveErrorText(error)}`
      );
    });
  const { mimeType, name, shortcutDetails } = response.data;
  if (!mimeType) {
    throw new Error(
      `Google Drive could not read file ${fileId}: no file type was returned.`
    );
  }
  return {
    fileId,
    mimeType,
    name: name ?? '',
    targetId: shortcutDetails?.targetId ?? undefined,
  };
}

function driveErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const status =
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number'
      ? ` (${error.status})`
      : '';
  return `${message}${status}`;
}

function downloadName({
  fileId,
  fileName,
  source,
  exportMimeType,
}: {
  fileId: string;
  fileName: string | undefined;
  source: DownloadSource;
  exportMimeType: string | undefined;
}): string {
  const ext = exportMimeType
    ? fileNaming.extensionFor({ name: '', mimeType: exportMimeType })
    : fileNaming.extensionFor(source);
  if (!fileName) {
    return ext ? `${fileId}.${ext}` : fileId;
  }
  if (!exportMimeType || !ext) {
    return fileName;
  }
  return fileName.toLowerCase().endsWith(`.${ext}`)
    ? fileName
    : `${fileName}.${ext}`;
}

async function googledlCall({
  url,
  auth,
  files,
  fileName,
  signal,
}: {
  url: string;
  auth: GoogleDriveAuthValue;
  files: FilesService;
  fileName: string;
  signal: AbortSignal | undefined;
}): Promise<string> {
  const accessToken = await getAccessToken(auth);

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal,
  }).catch((error: unknown) =>
    Promise.reject(
      new Error(
        `Error when download file:\n\tDownload file response: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    )
  );

  if (!response.ok || !response.body) {
    const reason = await driveError.messageOfResponse(response);
    throw new Error(
      `Error when download file:\n\tDownload file response: ${response.status} ${response.statusText}${
        reason ? `: ${reason}` : ''
      }`
    );
  }

  signal?.throwIfAborted();

  return files.write({
    fileName,
    // @ts-expect-error -- undici streams a Node web ReadableStream body; the DOM fetch types omit the fromWeb overload
    data: Readable.fromWeb(response.body),
  });
}

const GOOGLE_EXPORT_TYPES: Record<string, string | undefined> = {
  'application/vnd.google-apps.document':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.google-apps.spreadsheet':
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.google-apps.presentation':
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.google-apps.drawing': 'application/pdf',
};

const SHORTCUT_MIME_TYPE = 'application/vnd.google-apps.shortcut';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

type DownloadSource = { fileId: string; mimeType: string; name: string };
