import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFile } from '../src/lib/action/read-file';
import { driveDownloadFile } from '../src/lib/action/drive-download-file';
import { driveListFiles } from '../src/lib/action/drive-list-files';
import { googleDriveListFiles } from '../src/lib/action/list-files.action';
import { driveExportWorkspaceFile } from '../src/lib/action/drive-export-workspace-file';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

const SHORTCUT = 'application/vnd.google-apps.shortcut';
const DOC = 'application/vnd.google-apps.document';

beforeEach(() => {
  fakeDrive.reset();
  fakeDrive.addFile({ id: 'pdf', name: 'scan.pdf' });
  fakeDrive.addFile({ id: 'doc', name: 'Plan', mimeType: DOC });
  fakeDrive.addFile({ id: 'slides', name: 'Deck', mimeType: 'application/vnd.google-apps.presentation' });
  fakeDrive.addFile({ id: 'drawing', name: 'Sketch', mimeType: 'application/vnd.google-apps.drawing' });
  fakeDrive.addFile({ id: 'form', name: 'Signup', mimeType: 'application/vnd.google-apps.form' });
  fakeDrive.addFile({ id: 'to-pdf', name: 'scan.pdf', mimeType: SHORTCUT, shortcutDetails: { targetId: 'pdf', targetMimeType: 'application/pdf' } });
  fakeDrive.addFile({ id: 'to-doc', name: 'Plan', mimeType: SHORTCUT, shortcutDetails: { targetId: 'doc', targetMimeType: DOC } });
});
afterEach(() => vi.unstubAllGlobals());

const human = (fileId: string) => readFile.run(driveTestContext.actionContext({ action: readFile, propsValue: { fileId, fileName: undefined }, files: fakeDrive.files }));
const ai = (fileId: string) => driveDownloadFile.run(driveTestContext.actionContext({ action: driveDownloadFile, propsValue: { file_id: fileId, destination_file_name: undefined }, files: fakeDrive.files }));
const exportAs = ({ fileId, mimeType }: { fileId: string; mimeType: string }) =>
  driveExportWorkspaceFile.run(driveTestContext.actionContext({ action: driveExportWorkspaceFile, propsValue: { file_id: fileId, mime_type: mimeType }, files: fakeDrive.files }));
const writtenNames = () => fakeDrive.state.written.map(({ fileName }) => fileName);

describe.each([{ step: 'Download File', run: human }, { step: 'Download File Content (AI)', run: ai }])('$step', ({ run }) => {
  it('PIE-2093 exports a Google Drawing as PDF', async () => {
    await run('drawing');
    expect(fakeDrive.state.written).toEqual([{ fileName: 'drawing.pdf', text: 'application/pdf export of drawing' }]);
  });

  it('PIE-2093 follows a shortcut to a file', async () => {
    await run('to-pdf');
    expect(fakeDrive.state.written[0]?.text).toBe('bytes of pdf');
  });

  it('PIE-2093 follows a shortcut to a Google Doc', async () => {
    await run('to-doc');
    expect(fakeDrive.state.written[0]?.text).toContain('export of doc');
    expect(writtenNames()[0]).toMatch(/\.docx$/);
  });

  it("PIE-2093 passes on Google's reason for a type that cannot be downloaded", async () => {
    await expect(run('form')).rejects.toThrow('Only files with binary content can be downloaded');
  });

  it.each([
    { name: 'song.mp3', mimeType: 'audio/mpeg', extension: 'mp3' },
    { name: 'clip.MOV', mimeType: 'video/quicktime', extension: 'mov' },
    { name: 'plan.dwg', mimeType: 'application/octet-stream', extension: 'dwg' },
    { name: 'photo.jpg', mimeType: 'image/jpeg', extension: 'jpg' },
    { name: 'song', mimeType: 'audio/mpeg', extension: 'mp3' },
    { name: 'notes', mimeType: 'text/markdown', extension: 'md' },
    { name: 'report v1.2', mimeType: 'application/pdf', extension: 'pdf' },
  ])('PIE-2099 $name ($mimeType) is saved as .$extension when File Name is empty', async ({ name, mimeType, extension }) => {
    fakeDrive.addFile({ id: 'item', name, mimeType });
    await run('item');
    expect(writtenNames()).toEqual([expect.stringMatching(new RegExp(`^item\\.${extension}$`, 'i'))]);
  });
});

describe('PIE-2099 the same extension rule in the other download steps', () => {
  beforeEach(() => {
    fakeDrive.addFile({ id: 'folder', mimeType: 'application/vnd.google-apps.folder' });
    fakeDrive.addFile({ id: 'dwg', name: 'plan.dwg', mimeType: 'application/octet-stream', parents: ['folder'] });
    fakeDrive.addFile({ id: 'mp3', name: 'song', mimeType: 'audio/mpeg', parents: ['folder'] });
  });

  it('List Files', async () => {
    await googleDriveListFiles.run(driveTestContext.actionContext({ action: googleDriveListFiles, propsValue: { folderId: 'folder', depthLevel: 1, downloadFiles: true, include_team_drives: false, includeTrashed: false }, files: fakeDrive.files }));
    expect(writtenNames()).toEqual(['plan.dwg', 'song.mp3']);
  });

  it('List Folder Contents (AI)', async () => {
    await driveListFiles.run(driveTestContext.actionContext({ action: driveListFiles, propsValue: { folder_id: 'folder', depth_level: 1, download_files: true, include_team_drives: false, include_trashed: false }, files: fakeDrive.files }));
    expect(writtenNames()).toEqual(['plan.dwg', 'song.mp3']);
  });

  it('Export Google Doc saves Markdown as .md', async () => {
    await exportAs({ fileId: 'doc', mimeType: 'text/markdown' });
    expect(writtenNames()).toEqual(['doc.md']);
  });
});

describe('PIE-2129 export formats match what Google offers', () => {
  it('every format labelled Slides exports a presentation', async () => {
    const refused: string[] = [];
    for (const { label, value } of driveExportWorkspaceFile.props.mime_type.options.options) {
      if (!label.includes('Slides')) continue;
      await exportAs({ fileId: 'slides', mimeType: value }).catch(() => refused.push(label));
    }
    expect(refused).toEqual([]);
  });
});
