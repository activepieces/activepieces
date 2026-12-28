import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addPermission } from '../src/lib/action/add-permission.action';
import { driveShareFile } from '../src/lib/action/drive-share-file';
import { deletePermission } from '../src/lib/action/delete-permission.action';
import { driveRemovePermission } from '../src/lib/action/drive-remove-permission';
import { driveUpdatePermission } from '../src/lib/action/drive-update-permission';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

beforeEach(() => {
  fakeDrive.reset();
  fakeDrive.addFile({ id: 'file' });
});
afterEach(() => vi.unstubAllGlobals());

const EMAIL = 'jane.doe@example.com';
const NOT_SENT = `Bad Request. User message: "Sorry, the items were successfully shared but emails could not be sent to ${EMAIL}."`;
const NOT_ALLOWED = 'Bad Request. User message: "ACL change not allowed."';

const share = {
  human: () => addPermission.run(driveTestContext.actionContext({ action: addPermission, propsValue: { fileId: 'file', user_email: EMAIL, permission_name: 'reader', send_invitation_email: true, include_team_drives: false } })),
  ai: () => driveShareFile.run(driveTestContext.actionContext({ action: driveShareFile, propsValue: { file_id: 'file', user_email: EMAIL, role: 'reader', send_invitation_email: true } })),
};
const remove = {
  human: ({ email, fileId = 'file' }: Target) => deletePermission.run(driveTestContext.actionContext({ action: deletePermission, propsValue: { fileId, user_email: email, permission_name: 'reader' } })),
  ai: ({ email, fileId = 'file' }: Target) => driveRemovePermission.run(driveTestContext.actionContext({ action: driveRemovePermission, propsValue: { file_id: fileId, user_email: email, role: 'reader' } })),
};
const update = ({ email, fileId = 'file' }: Target) =>
  driveUpdatePermission.run(driveTestContext.actionContext({ action: driveUpdatePermission, propsValue: { file_id: fileId, user_email: email, new_role: 'writer' } }));

describe.each([{ step: 'Share File or Folder', run: share.human }, { step: 'Share File with User (AI)', run: share.ai }])('PIE-2125 $step', ({ run }) => {
  it('succeeds with a note when the item is shared but the email is not sent', async () => {
    fakeDrive.state.onShare = () => ({ shared: true, innerMessage: NOT_SENT });
    const result = await run().catch((error: unknown) => ({ failedWith: String(error) }));
    expect(result).toMatchObject({ id: 'perm-1', role: 'reader', note: expect.stringMatching(/email/i) });
  });

  it("fails with Google's own reason when nothing was shared", async () => {
    fakeDrive.state.onShare = () => ({ shared: false, innerMessage: NOT_ALLOWED });
    await expect(run()).rejects.toThrow('ACL change not allowed');
  });
});

describe('PIE-2126 the email is matched whatever its capitals and spaces', () => {
  const spellings = [EMAIL, 'Jane.Doe@Example.com', `${EMAIL} `, ` ${EMAIL}`];

  beforeEach(() => {
    fakeDrive.state.permissions.set('file', [{ id: 'perm-9', type: 'user', role: 'reader', emailAddress: EMAIL }]);
  });

  it.each(spellings)('Remove Access: %j', async (email) => {
    expect(await remove.human({ email })).toMatchObject({ removed: true });
    expect(fakeDrive.state.permissions.get('file')).toEqual([]);
  });

  it.each(spellings)('Remove Permission (AI): %j', async (email) => {
    expect(await remove.ai({ email })).toMatchObject({ removed: true });
    expect(fakeDrive.state.permissions.get('file')).toEqual([]);
  });

  it.each(spellings)('Update Permission Role (AI): %j', async (email) => {
    expect(await update({ email })).toMatchObject({ updated: true });
    expect(fakeDrive.state.permissions.get('file')?.[0]?.role).toBe('writer');
  });
});

describe('Not in a ticket: the person is past the first 100 permissions of a shared drive item', () => {
  beforeEach(() => {
    fakeDrive.addFile({ id: 'shared', driveId: 'sd-1' });
    const others = Array.from({ length: 100 }, (_, index) => ({ id: `other-${index}`, type: 'user', role: 'reader', emailAddress: `user${index}@example.com` }));
    fakeDrive.state.permissions.set('shared', [...others, { id: 'perm-9', type: 'user', role: 'reader', emailAddress: EMAIL }]);
  });

  it.each([{ step: 'Remove Access', run: remove.human }, { step: 'Remove Permission (AI)', run: remove.ai }])('$step', async ({ run }) => {
    expect(await run({ email: EMAIL, fileId: 'shared' })).toMatchObject({ removed: true });
  });

  it('Update Permission Role (AI)', async () => {
    expect(await update({ email: EMAIL, fileId: 'shared' })).toMatchObject({ updated: true });
  });
});

type Target = { email: string; fileId?: string };
