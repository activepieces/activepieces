import querystring from 'querystring';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { chunk } from '@activepieces/pieces-framework';
import { drive as googleDrive, drive_v3 } from '@googleapis/drive';
import { GoogleDriveAuthValue, createGoogleClient, getAccessToken } from '../auth';
import { driveDeadline } from './deadline';
import { driveError } from './drive-error';
import { common } from './index';

export async function listDriveFiles<T = DriveTreeItem>({
  auth,
  params,
}: {
  auth: GoogleDriveAuthValue;
  params: Record<string, string>;
}): Promise<T[]> {
  const listing = await listDriveFilesWithStatus<T>({ auth, params });
  if (listing.incompleteSearch) {
    throw new Error(
      'Google Drive could not search every file in this folder. Try again.'
    );
  }
  return listing.files;
}

export async function resolveFolderScope({
  auth,
  folderId,
  includeTeamDrives,
  includeTrashed,
}: {
  auth: GoogleDriveAuthValue;
  folderId: string;
  includeTeamDrives: boolean;
  includeTrashed?: boolean;
}): Promise<{ params: Record<string, string>; lookupError: unknown }> {
  const { folder, lookupError } = await tryLookUpFolder({ auth, folderId });
  if (lookupError && includeTeamDrives) {
    throw lookupError;
  }
  assertNotInBin({ folder, folderId, includeTrashed });
  const driveId = folder?.driveId;
  const params: Record<string, string> = driveId
    ? {
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
        corpora: 'drive',
        driveId,
      }
    : {
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: includeTeamDrives ? 'true' : 'false',
        corpora: 'user',
      };
  return { params, lookupError };
}

export async function resolveSearchScope({
  auth,
  folderId,
  includeTeamDrives,
  includeTrashed,
}: {
  auth: GoogleDriveAuthValue;
  folderId: string | undefined;
  includeTeamDrives: boolean;
  includeTrashed: boolean;
}): Promise<{ params: SearchParams; lookupError: unknown }> {
  if (includeTeamDrives || !folderId) {
    const { folder, lookupError } =
      folderId && !includeTrashed
        ? await tryLookUpFolder({ auth, folderId })
        : { folder: undefined, lookupError: undefined };
    assertNotInBin({ folder, folderId, includeTrashed });
    return {
      params: {
        supportsAllDrives: true,
        includeItemsFromAllDrives: includeTeamDrives,
        corpora: includeTeamDrives ? 'allDrives' : 'user',
      },
      lookupError: driveError.isNoAccess(lookupError) ? undefined : lookupError,
    };
  }
  const { folder, lookupError } = await tryLookUpFolder({ auth, folderId });
  assertNotInBin({ folder, folderId, includeTrashed });
  const driveId = folder?.driveId;
  const params: SearchParams = driveId
    ? {
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
        corpora: 'drive',
        driveId,
      }
    : {
        supportsAllDrives: true,
        includeItemsFromAllDrives: false,
        corpora: 'user',
      };
  return { params, lookupError };
}

export function assertEmptyIsReal({
  found,
  lookupError,
}: {
  found: number;
  lookupError: unknown;
}): void {
  if (found === 0 && lookupError) {
    throw lookupError;
  }
}

export async function assertFolderIsWatched({
  auth,
  folderId,
  includeTeamDrives,
  isRepublish = false,
}: {
  auth: GoogleDriveAuthValue;
  folderId: string | undefined;
  includeTeamDrives: boolean | undefined;
  isRepublish?: boolean;
}): Promise<void> {
  if (!folderId) {
    return;
  }
  const { folder, lookupError } = await tryLookUpFolder({ auth, folderId });
  assertNotInBin({ folder, folderId });
  const stops = includeTeamDrives
    ? !isRepublish && !driveError.isNoAccess(lookupError)
    : !isRepublish || driveError.statusOf(lookupError) === 404;
  if (lookupError && stops) {
    throw lookupError;
  }
  if (folder?.driveId && !includeTeamDrives) {
    throw new Error(
      'The chosen folder is in a shared drive. Turn on Include Team Drives, then try again.'
    );
  }
}

function assertNotInBin({
  folder,
  folderId,
  includeTrashed,
}: {
  folder: drive_v3.Schema$File | undefined;
  folderId: string | undefined;
  includeTrashed?: boolean;
}): void {
  if (!folder?.trashed || includeTrashed) {
    return;
  }
  const advice =
    includeTrashed === undefined
      ? 'Restore it in Google Drive or choose another folder.'
      : 'Restore it in Google Drive, choose another folder, or turn on Include Trashed.';
  throw new Error(
    `The folder "${folder.name ?? folderId}" is in the bin. ${advice}`
  );
}

async function tryLookUpFolder({
  auth,
  folderId,
}: {
  auth: GoogleDriveAuthValue;
  folderId: string;
}): Promise<FolderLookup> {
  return lookUpFolder({ auth, folderId }).then(
    (folder) => ({ folder, lookupError: undefined }),
    (lookupError: unknown) => ({ folder: undefined, lookupError })
  );
}

async function lookUpFolder({
  auth,
  folderId,
}: {
  auth: GoogleDriveAuthValue;
  folderId: string;
}): Promise<drive_v3.Schema$File | undefined> {
  if (folderId === 'root') {
    return undefined;
  }
  const drive = googleDrive({
    version: 'v3',
    auth: await createGoogleClient(auth),
  });
  const response = await driveDeadline.runWithin({
    ms: driveDeadline.folderLookupMs,
    message: 'Google Drive took too long to find the folder. Try again.',
    call: (signal) =>
      drive.files.get(
        {
          fileId: folderId,
          fields: 'id, driveId, name, trashed',
          supportsAllDrives: true,
        },
        { signal }
      ),
  });
  return response.data;
}

export async function listDriveFilesRecursive({
  auth,
  rootFolderId,
  maxLevel,
  includeTrashed,
  includeTeamDrives,
  fields = TREE_FIELDS,
}: {
  auth: GoogleDriveAuthValue;
  rootFolderId: string;
  maxLevel: number;
  includeTrashed: boolean;
  includeTeamDrives: boolean;
  fields?: string;
}): Promise<{ files: DriveTreeItem[]; incompleteSearch: boolean }> {
  const { params: scope, lookupError } = await resolveFolderScope({
    auth,
    folderId: rootFolderId,
    includeTeamDrives,
    includeTrashed,
  });
  const files: DriveTreeItem[] = [];
  let incompleteSearch = false;
  let currentLevelParentIds = [rootFolderId];

  for (let level = 0; level < maxLevel && currentLevelParentIds.length > 0; level++) {
    const nextLevelParentIds: string[] = [];

    for (const parentIdsChunk of chunk(currentLevelParentIds, PARENT_IDS_PER_QUERY)) {
      const parentsClause = parentIdsChunk.map(id => `'${common.escapeDriveQueryLiteral(id)}' in parents`).join(' or ');
      const q = parentIdsChunk.length > 1 ? `(${parentsClause})` : parentsClause;

      const page = await listDriveFilesWithStatus<DriveTreeItem>({
        auth,
        params: {
          q: includeTrashed ? q : `${q} and trashed=false`,
          fields: `nextPageToken,incompleteSearch,files(${fields})`,
          ...scope,
          pageSize: '1000',
        },
      });
      incompleteSearch = incompleteSearch || page.incompleteSearch;

      for (const file of page.files) {
        files.push(file);

        if (file.mimeType === 'application/vnd.google-apps.folder') {
          nextLevelParentIds.push(file.id);
        }
      }
    }

    currentLevelParentIds = nextLevelParentIds;
  }
  assertEmptyIsReal({ found: files.length, lookupError });

  return { files, incompleteSearch };
}

async function listDriveFilesWithStatus<T>({
  auth,
  params,
}: {
  auth: GoogleDriveAuthValue;
  params: Record<string, string>;
}): Promise<{ files: T[]; incompleteSearch: boolean }> {
  const accessToken = await getAccessToken(auth);
  const fields = params['fields'];
  const requestParams =
    fields && !fields.includes('incompleteSearch')
      ? { ...params, fields: `incompleteSearch,${fields}` }
      : params;
  const files: T[] = [];
  let incompleteSearch = false;

  let pageToken: string | undefined;
  do {
    const pageParams = pageToken ? { ...requestParams, pageToken } : requestParams;
    const response = await httpClient.sendRequest<{
      files?: T[];
      nextPageToken?: string;
      incompleteSearch?: boolean;
    }>({
      method: HttpMethod.GET,
      url: `https://www.googleapis.com/drive/v3/files?${querystring.stringify(pageParams)}`,
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    files.push(...(response.body.files ?? []));
    incompleteSearch = incompleteSearch || response.body.incompleteSearch === true;
    pageToken = response.body.nextPageToken;
  } while (pageToken);

  return { files, incompleteSearch };
}

const PARENT_IDS_PER_QUERY = 50;
const TREE_FIELDS = 'id,kind,mimeType,name,trashed,parents';

type FolderLookup = {
  folder: drive_v3.Schema$File | undefined;
  lookupError: unknown;
};

type SearchParams = Pick<
  drive_v3.Params$Resource$Files$List,
  'supportsAllDrives' | 'includeItemsFromAllDrives' | 'corpora' | 'driveId'
>;

export type DriveTreeItem = {
  id: string;
  name: string;
  mimeType: string;
  kind?: string;
  trashed?: boolean;
  parents?: string[];
};
