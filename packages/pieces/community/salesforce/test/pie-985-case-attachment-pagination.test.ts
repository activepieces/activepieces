import { describe, expect, it } from 'vitest';
import '../src/index';
import { attachmentRow, caseRow, db, diffIds, enable, linkRow, standIn, useCaseAttachmentStandIn } from './support/case-attachment-stand-in';

useCaseAttachmentStandIn();

describe('Salesforce New Case Attachment - cursor vs. capped queries', () => {
  it('emits every classic attachment when a File on another Case is newer than the 200th attachment', async () => {
    const { t0, pollOnce } = await enable();
    db['Case'].push(caseRow({ id: '500000000000001AAA', modMs: t0 - 3_600_000 }));
    db['Case'].push(caseRow({ id: '500000000000002AAA', modMs: t0 + 300_000 }));
    for (let i = 1; i <= 250; i++) {
      db['Attachment'].push(attachmentRow({ id: `00P${String(i).padStart(15, '0')}`, caseId: '500000000000001AAA', ms: t0 + i * 1000 }));
    }
    db['ContentDocument'].push({ Id: '069000000000001AAA', Title: 'contract', FileExtension: 'pdf' });
    db['ContentDocumentLink'].push(linkRow({ id: '06A000000000001AAA', caseId: '500000000000002AAA', docId: '069000000000001AAA', ms: t0 + 300_000 }));

    const emitted: string[] = [];
    for (let p = 0; p < 5; p++) emitted.push(...(await pollOnce()));

    const expected = [...db['Attachment'].map((a) => String(a['Id'])), '06A000000000001AAA'];
    expect(diffIds({ emitted, expected })).toEqual({ missingCount: 0, firstMissing: [], extra: [] });
  });

  it('emits every classic attachment when Salesforce returns the >200 matches in an arbitrary order', async () => {
    const { t0, pollOnce } = await enable();
    standIn.unordered = 'shuffle';
    db['Case'].push(caseRow({ id: '500000000000001AAA', modMs: t0 - 3_600_000 }));
    for (let i = 1; i <= 250; i++) {
      db['Attachment'].push(attachmentRow({ id: `00P${String(i).padStart(15, '0')}`, caseId: '500000000000001AAA', ms: t0 + i * 1000 }));
    }

    const emitted: string[] = [];
    for (let p = 0; p < 5; p++) emitted.push(...(await pollOnce()));

    expect(diffIds({ emitted: emitted, expected: db['Attachment'].map((a) => String(a['Id'])) })).toEqual({ missingCount: 0, firstMissing: [], extra: [] });
  });

  it('emits a File added to a Case when more than 200 Cases were modified since the last attachment', async () => {
    const { t0, pollOnce } = await enable();
    for (let i = 1; i <= 250; i++) {
      db['Case'].push(caseRow({ id: `500${String(i).padStart(15, '0')}`, modMs: t0 + i * 1000 + (i === 250 ? 500 : 0) }));
    }
    db['ContentDocument'].push({ Id: '069000000000001AAA', Title: 'screenshot', FileExtension: 'png' });
    db['ContentDocumentLink'].push(linkRow({ id: '06A000000000001AAA', caseId: `500${String(250).padStart(15, '0')}`, docId: '069000000000001AAA', ms: t0 + 250_000 }));

    const emitted: string[] = [];
    for (let p = 0; p < 5; p++) emitted.push(...(await pollOnce()));

    expect(emitted).toContain('06A000000000001AAA');
  });
});
