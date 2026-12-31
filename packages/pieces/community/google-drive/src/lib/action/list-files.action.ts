import { googleDriveAuth } from '../auth';
import { Property, createAction } from "@activepieces/pieces-framework";
import { common } from '../common';
import { downloadListedFiles } from '../common/download-listed-files';
import { listDriveFilesRecursive } from '../common/list-drive-files';
import { listFilesActionOutputSchema } from '../output-schemas';

interface ListFilesResult {
  type: string;
  incompleteSearch: boolean;
  files: unknown[];
  downloadedFiles?: string[];
}

export const googleDriveListFiles = createAction({
  auth: googleDriveAuth,
  name: 'list-files',
  classification: 'SEARCH',
  displayName: 'List Files',
  description: 'List the files and folders inside a folder.',
  audience: 'human',
  aiMetadata: { description: 'Lists files and subfolders inside a given Drive folder, with optional recursion to a chosen depth and optional download of each file\'s content. Use to enumerate the contents of a known folder ID. Read-only and idempotent. Requires the folder ID, not a name.', idempotent: true },
  props: {
    folderId: Property.ShortText({
      displayName: 'Folder ID',
      description: 'The ID after /folders/ in the folder URL, or from an earlier step.',
      required: true,
      placeholder: '1aMEtTqIYn5651wdK7WLxaK_SDim4mvXW',
    }),

    depthLevel: Property.Number({
      displayName: 'Folder Depth',
      description: '1 lists only this folder; 2 adds its subfolders, and so on.',
      required: false,
      defaultValue: 1,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),

    downloadFiles: Property.Checkbox({
      displayName: 'Download Files',
      description: 'Also download every file. A failed download adds an error to its file.',
      required: false,
      defaultValue: false
    }),

    include_team_drives: common.properties.team_drives_always_on,

    includeTrashed: Property.Checkbox({
      displayName: 'Include Trashed',
      description: 'Also list files that are in the bin.',
      required: false,
      defaultValue: false,
      advanced: true
    }),
  },
  outputSchema: listFilesActionOutputSchema,
  async run(context) {
    const result: ListFilesResult = {
      type: 'drive#fileList',
      incompleteSearch: false,
      files: [],
    }

    const depthLevel = context.propsValue.depthLevel || 1;
    
    // Get files level-by-level, batching all folders at a level into as few queries as possible
    const listing = await listDriveFilesRecursive({
      auth: context.auth,
      rootFolderId: context.propsValue.folderId,
      maxLevel: depthLevel,
      includeTrashed: context.propsValue.includeTrashed ?? false,
      includeTeamDrives: context.propsValue.include_team_drives ?? false,
    });
    const files = listing.files;
    result.incompleteSearch = listing.incompleteSearch;

    if (context.propsValue.downloadFiles) {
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
  }
});
