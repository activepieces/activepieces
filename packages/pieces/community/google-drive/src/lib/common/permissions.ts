import { drive_v3 } from '@googleapis/drive';
import { driveError } from './drive-error';

function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

async function* pagesOf({
  drive,
  fileId,
  fields,
}: {
  drive: drive_v3.Drive;
  fileId: string;
  fields: string;
}): AsyncGenerator<drive_v3.Schema$Permission[]> {
  let pageToken: string | undefined = undefined;
  do {
    const request: drive_v3.Params$Resource$Permissions$List = {
      fileId,
      fields: `nextPageToken,permissions(${fields})`,
      supportsAllDrives: true,
      ...(pageToken ? { pageToken } : {}),
    };
    const page: drive_v3.Schema$PermissionList = (
      await drive.permissions.list(request)
    ).data;
    yield page.permissions ?? [];
    pageToken = page.nextPageToken ?? undefined;
  } while (pageToken);
}

async function listAll({
  drive,
  fileId,
  fields,
}: {
  drive: drive_v3.Drive;
  fileId: string;
  fields: string;
}): Promise<drive_v3.Schema$Permission[]> {
  const permissions: drive_v3.Schema$Permission[] = [];
  for await (const page of pagesOf({ drive, fileId, fields })) {
    permissions.push(...page);
  }
  return permissions;
}

async function findUser({
  drive,
  fileId,
  email,
  role,
  fields = LOOKUP_FIELDS,
}: {
  drive: drive_v3.Drive;
  fileId: string;
  email: string;
  role?: string;
  fields?: string;
}): Promise<drive_v3.Schema$Permission | undefined> {
  const wanted = normalizeEmail(email);
  if (!wanted) {
    return undefined;
  }
  for await (const page of pagesOf({ drive, fileId, fields })) {
    const match = page.find(
      (permission) =>
        normalizeEmail(permission.emailAddress) === wanted &&
        (role === undefined || permission.role === role)
    );
    if (match) {
      return match;
    }
  }
  return undefined;
}

async function removeRole({
  drive,
  fileId,
  email,
  role,
}: {
  drive: drive_v3.Drive;
  fileId: string;
  email: string;
  role: string;
}): Promise<{ removed: boolean; message: string }> {
  const permission = await findUser({ drive, fileId, email, role });
  if (!permission?.id) {
    return { removed: false, message: 'Permission not found' };
  }
  await drive.permissions.delete({
    fileId,
    permissionId: permission.id,
    supportsAllDrives: true,
  });
  return { removed: true, message: 'Permission removed' };
}

async function shareWithUser({
  drive,
  fileId,
  email,
  role,
  sendNotificationEmail,
}: {
  drive: drive_v3.Drive;
  fileId: string;
  email: string;
  role: string;
  sendNotificationEmail: boolean;
}): Promise<SharedPermission> {
  try {
    const created = await drive.permissions.create({
      requestBody: { type: 'user', role, emailAddress: email },
      fileId,
      sendNotificationEmail,
      supportsAllDrives: true,
      fields: SHARE_FIELDS,
    });
    return created.data;
  } catch (error) {
    const { reason, message } = driveError.detailOf(error);
    if (reason !== 'invalidSharingRequest' || !message) {
      throw error;
    }
    if (!message.toLowerCase().includes('successfully shared')) {
      throw new Error(message);
    }
    const permission = await findUser({
      drive,
      fileId,
      email,
      fields: SHARE_FIELDS,
    }).catch(() => undefined);
    return {
      ...(permission ?? { type: 'user', role, emailAddress: email }),
      note: EMAIL_NOT_SENT,
    };
  }
}

const LOOKUP_FIELDS = 'id,emailAddress,role';
const SHARE_FIELDS =
  'kind,id,type,role,emailAddress,displayName,photoLink,pendingOwner,deleted,permissionDetails';
const EMAIL_NOT_SENT =
  'The item is shared, but Google could not send the invitation email.';

export const drivePermissions = {
  findUser,
  listAll,
  removeRole,
  shareWithUser,
};

type SharedPermission = drive_v3.Schema$Permission & { note?: string };
