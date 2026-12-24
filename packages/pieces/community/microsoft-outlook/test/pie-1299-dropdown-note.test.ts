import { describe, expect, it } from 'vitest';
import { draftMessageIdDropdown, messageIdDropdown } from '../src/lib/common/props';

describe('PIE-1299 message dropdowns say they only list the newest 50', () => {
	it('tells the user how to reach older emails and drafts', () => {
		const message = messageIdDropdown({ displayName: 'Email', description: 'Pick one.', required: true });
		const draft = draftMessageIdDropdown({ displayName: 'Draft', description: 'Pick one.', required: true });
		expect(message.description).toContain('50 newest emails');
		expect(message.description).toContain('map its message ID');
		expect(draft.description).toContain('50 newest drafts');
		expect(draft.description).toContain('map its message ID');
	});
});
