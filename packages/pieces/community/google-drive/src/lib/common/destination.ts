import { drive_v3 } from '@googleapis/drive';
import { driveDeadline } from './deadline';
import { driveError } from './drive-error';

function requireFolder({
  folderId,
  label,
}: {
  folderId: string | null | undefined;
  label: string;
}): string {
  const trimmed = folderId?.trim();
  if (!trimmed) {
    throw new Error(
      `${label} is empty. Choose a folder, or use "root" for My Drive.`
    );
  }
  return trimmed;
}

function leaveToMainCall(error: unknown): undefined {
  if (!driveError.isPassing(error)) {
    return undefined;
  }
  const reason =
    driveError.detailOf(error).message ??
    (error instanceof Error ? error.message : String(error));
  throw new Error(
    `Google Drive could not check the destination folder: ${reason}. Try again.`
  );
}

async function assertUsable({
  drive,
  folderId,
}: {
  drive: drive_v3.Drive;
  folderId: string | null | undefined;
}): Promise<void> {
  const id = folderId?.trim();
  if (!id || id === 'root') {
    return;
  }
  const folder = await driveDeadline.runWithin({
    ms: driveDeadline.folderLookupMs,
    message:
      'Google Drive took too long to check the destination folder. Try again.',
    call: (signal) =>
      drive.files
        .get(
          { fileId: id, fields: 'id,name,trashed', supportsAllDrives: true },
          { signal }
        )
        .then(
          (response) => response.data,
          (error: unknown) => leaveToMainCall(error)
        ),
  });
  if (folder?.trashed) {
    throw new Error(
      `The destination folder "${folder.name ?? id}" is in the bin. Restore it in Google Drive or choose another folder.`
    );
  }
}

export const driveDestination = {
  assertUsable,
  requireFolder,
};
