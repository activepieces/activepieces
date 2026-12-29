import { FilesService } from '@activepieces/pieces-framework';
import { GoogleDriveAuthValue } from '../auth';
import { fileNaming } from './file-name';
import { downloadFileFromDrive } from './get-file-content';
import { DriveTreeItem } from './list-drive-files';

export async function downloadListedFiles({
  auth,
  files,
  items,
}: {
  auth: GoogleDriveAuthValue;
  files: FilesService;
  items: DriveTreeItem[];
}): Promise<{ files: ListedFile[]; downloadedFiles: string[] }> {
  const listed: ListedFile[] = [];
  const downloadedFiles: string[] = [];
  for (const item of items) {
    if (item.mimeType === FOLDER_MIME_TYPE) {
      listed.push(item);
      continue;
    }
    try {
      const downloadedFile = await downloadFileFromDrive({
        auth,
        files,
        fileId: item.id,
        fileName: item.mimeType.startsWith(GOOGLE_TYPE_PREFIX)
          ? item.name
          : fileNaming.withExtension(item),
      });
      listed.push({ ...item, downloadedFile });
      downloadedFiles.push(downloadedFile);
    } catch (error) {
      listed.push({
        ...item,
        downloadError: error instanceof Error ? error.message : 'Download failed',
      });
    }
  }
  return { files: listed, downloadedFiles };
}

const GOOGLE_TYPE_PREFIX = 'application/vnd.google-apps.';
const FOLDER_MIME_TYPE = `${GOOGLE_TYPE_PREFIX}folder`;

type ListedFile = DriveTreeItem & {
  downloadedFile?: string;
  downloadError?: string;
};
