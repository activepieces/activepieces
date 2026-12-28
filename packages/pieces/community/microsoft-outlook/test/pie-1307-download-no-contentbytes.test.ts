import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadAttachmentAction } from '../src/lib/actions/download-email-attachment';
import { fakeAuth, installFakeGraph } from './fake-graph-mailbox';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('PIE-1307 Download Attachment output', () => {
	it('returns the stored file and metadata without the base64 contentBytes', async () => {
		const graph = installFakeGraph();
		graph.mails.push({ id: 'm1', at: '2026-11-01T10:00:00Z', folder: 'inbox', attachments: [{ id: 'a1', name: 'invoice.pdf' }] });
		const written: { fileName: string; data: Buffer }[] = [];
		const files = {
			write: async (file: { fileName: string; data: Buffer }) => {
				written.push(file);
				return 'https://files/invoice.pdf';
			},
		};

		const output = (await downloadAttachmentAction.run({
			auth: fakeAuth,
			propsValue: { messageId: 'm1' },
			files,
		} as never)) as Record<string, unknown>[];

		expect(output).toHaveLength(1);
		expect(output[0]).not.toHaveProperty('contentBytes');
		expect(output[0]).toMatchObject({ id: 'a1', name: 'invoice.pdf', file: 'https://files/invoice.pdf' });
		expect(written[0].data.toString()).toBe('pdf');
	});
});
