import { describe, expect, it } from 'vitest';
import { findEmailActionOutputSchema } from '../src/lib/output-schemas';

describe('PIE-1311 Find Email count label', () => {
	it('labels totalCount as the number of emails returned, not a mailbox total', () => {
		const field = findEmailActionOutputSchema.fields.find((item) => item.key === 'totalCount');
		expect(field?.label).toBe('Emails Returned');
	});
});
