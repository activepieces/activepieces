import { describe, expect, it } from 'vitest';
import '../src/index';
import { newCaseAttachmentTriggerOutputSchema } from '../src/lib/output-schemas';
import { attachmentRow, caseRow, db, enable, linkRow, sfDate, useCaseAttachmentStandIn } from './support/case-attachment-stand-in';

useCaseAttachmentStandIn();

describe('Salesforce New Case Attachment - advertised fields on File events', () => {
  it('fills the advertised Case ID and Name for a File added to a Case, as it does for a classic Attachment', async () => {
    const advertised = Object.fromEntries(newCaseAttachmentTriggerOutputSchema.fields.map((f) => [f.label, f.key]));
    expect(advertised['Case ID']).toBe('ParentId');
    expect(advertised['Name']).toBe('Name');

    const { t0, runOnce } = await enable();
    db['Case'].push(caseRow({ id: '500000000000003AAA', modMs: t0 + 20_000 }));
    db['Attachment'].push(attachmentRow({ id: '00P000000000000009', caseId: '500000000000003AAA', ms: t0 + 5_000 }));
    db['ContentDocument'].push({ Id: '069000000000003AAA', Title: 'contract', FileExtension: 'pdf', FileType: 'PDF' });
    db['ContentDocumentLink'].push(linkRow({ id: '06A000000000003AAA', caseId: '500000000000003AAA', docId: '069000000000003AAA', ms: t0 + 10_000 }));

    const events = await runOnce();
    const classic = events.find((e) => e['attachment_type'] === 'Classic') ?? {};
    const file = events.find((e) => e['attachment_type'] === 'File') ?? {};
    expect(classic[advertised['Case ID']]).toBe('500000000000003AAA');
    expect(String(classic[advertised['Name']])).toContain('00P000000000000009');
    expect(file[advertised['Case ID']]).toBe('500000000000003AAA');
    expect(String(file[advertised['Name']] ?? '')).toContain('contract');
    expect(file['Name']).toBe('contract.pdf');
    expect(file['ContentType']).toBe('application/pdf');
    expect(file['CreatedDate']).toBe(sfDate(t0 + 10_000));
  });
});
