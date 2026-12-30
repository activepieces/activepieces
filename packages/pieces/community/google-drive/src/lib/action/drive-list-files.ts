import { googleDriveAuth } from '../auth';
import { Property, createAction } from '@activepieces/pieces-framework';
import { downloadListedFiles } from '../common/download-listed-files';
import { listDriveFilesRecursive } from '../common/list-drive-files';
import { driveFileFields } from '../common/file-fields';
import { driveListFilesOutputSchema } from '../output-schemas';

interface ListFilesResult {
  type: string;
  incompleteSearch: boolean;
  files: unknown[];
  downloadedFiles?: string[];
}

export const driveListFiles = createAction({
  auth: googleDriveAuth,
  name: 'drive_list_files',
  classification: 'SEARCH',
  displayName: 'List Folder Contents',
  description: 'List files from a Google Drive folder',
  audience: 'ai',
  aiMetadata: {
    description:
      'Lists files and subfolders inside a given folder ID, optionally recursing to a chosen depth and downloading each file\'s content. Use to enumerate the contents of a known folder; to find a file by name across Drive use `drive_search_files`. Read-only. Requires the folder ID, not a name.',
    idempotent: true,
  },
  outputSchema: driveListFilesOutputSchema,
  props: {
    folder_id: Property.ShortText({
      displayName: 'Folder ID',
      description:
        'The ID of the folder to list. Resolve it via `drive_search_files` (or any other source).',
      required: true,
    }),
    include_trashed: Property.Checkbox({
      displayName: 'Include Trashed',
      description: 'Include new files that have been trashed.',
      required: false,
      defaultValue: false,
    }),
    depth_level: Property.Number({
      displayName: 'Depth Level',
      description:
        'How many levels deep to search for files. 1 = current folder only, 2 = current + next level, etc.',
      required: false,
      defaultValue: 1,
    }),
    download_files: Property.Checkbox({
      displayName: 'Download Files',
      description: 'Also download each file. A failed download sets downloadError on it.',
      required: false,
      defaultValue: false,
    }),
    include_team_drives: Property.Checkbox({
      displayName: 'Include Team Drives',
      description:
        'No longer needed. Shared drive folders are listed either way.',
      defaultValue: false,
      required: false,
    }),
  },
  async run(context) {
    const result: ListFilesResult = {
      type: 'drive#fileList',
      incompleteSearch: false,
      files: [],
    };

    const depthLevel = context.propsValue.depth_level || 1;

    // Get files level-by-level, batching all folders at a level into as few queries as possible
    const listing = await listDriveFilesRecursive({
      auth: context.auth,
      rootFolderId: context.propsValue.folder_id,
      maxLevel: depthLevel,
      includeTrashed: context.propsValue.include_trashed ?? false,
      includeTeamDrives: context.propsValue.include_team_drives ?? false,
      fields: `${driveFileFields({
        schema: driveListFilesOutputSchema,
        listKey: 'files',
      })},parents`,
    });
    const files = listing.files;
    result.incompleteSearch = listing.incompleteSearch;

    if (context.propsValue.download_files) {
      const downloaded = await downloadListedFiles({
        auth: context.auth,
        files: context.files,
        items: files,
      });
      result.files = downloaded.files;
      result.downloadedFiles = downloaded.downloadedFiles;
    } else {
      result.files = files;
    }

    return result;
  },
});
