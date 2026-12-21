import { describe, expect, it } from 'vitest';
import '../src/index';
import { attachmentRow, caseRow, db, enable, linkRow, sfDate, useCaseAttachmentStandIn } from './support/case-attachment-stand-in';

useCaseAttachmentStandIn();

describe('Salesforce New Case Attachment - edits of delivered attachments', () => {
  it('does not re-emit a classic attachment that was renamed after it was delivered', async () => {
    const { t0, pollOnce } = await enable();
    db['Case'].push(caseRow({ id: '500000000000001AAA', modMs: t0 - 3_600_000 }));
    const a = attachmentRow({ id: '00P000000000000001', caseId: '500000000000001AAA', ms: t0 + 5_000 });
    db['Attachment'].push(a);

    const first = await pollOnce();
    expect(first).toEqual(['00P000000000000001']);

    a['Name'] = 'invoice-final.png';
    a['LastModifiedDate'] = sfDate(t0 + 60_000);
    a['SystemModstamp'] = sfDate(t0 + 60_000);
    db['Attachment'].push(attachmentRow({ id: '00P000000000000002', caseId: '500000000000001AAA', ms: t0 + 70_000 }));

    const second = await pollOnce();
    expect(second).toEqual(['00P000000000000002']);
  });

  it('does not re-emit a File link whose sharing was changed after it was delivered', async () => {
    const { t0, pollOnce } = await enable();
    const c = caseRow({ id: '500000000000002AAA', modMs: t0 + 10_000 });
    db['Case'].push(c);
    db['ContentDocument'].push({ Id: '069000000000001AAA', Title: 'contract', FileExtension: 'pdf' });
    db['ContentDocument'].push({ Id: '069000000000002AAA', Title: 'photo', FileExtension: 'jpg' });
    const link = linkRow({ id: '06A000000000001AAA', caseId: '500000000000002AAA', docId: '069000000000001AAA', ms: t0 + 10_000 });
    db['ContentDocumentLink'].push(link);

    const first = await pollOnce();
    expect(first).toEqual(['06A000000000001AAA']);

    link['Visibility'] = 'InternalUsers';
    link['SystemModstamp'] = sfDate(t0 + 80_000);
    db['ContentDocumentLink'].push(linkRow({ id: '06A000000000002AAA', caseId: '500000000000002AAA', docId: '069000000000002AAA', ms: t0 + 85_000 }));
    c['SystemModstamp'] = sfDate(t0 + 90_000);

    const second = await pollOnce();
    expect(second).toEqual(['06A000000000002AAA']);
  });
});
