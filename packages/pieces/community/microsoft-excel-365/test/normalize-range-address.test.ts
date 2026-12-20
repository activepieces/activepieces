import { describe, expect, it } from 'vitest';
import { normalizeRangeAddress } from '../src/lib/common/helpers';

describe('normalizeRangeAddress', () => {
	it.each([
		['A1', 'A1'],
		['A1:C5', 'A1:C5'],
		['a1:c5', 'A1:C5'],
		['$A$1:$C$5', '$A$1:$C$5'],
		[' A1:C5 ', 'A1:C5'],
		['A:C', 'A:C'],
		['2:5', '2:5'],
		['AA10:AB20', 'AA10:AB20'],
	])('accepts %j as %j', (input, expected) => {
		expect(normalizeRangeAddress(input)).toBe(expected);
	});

	it.each(['', 'A', 'A0', 'Sheet2!A1', "A1')/delete", 'A1:', 'A:5'])('rejects %j', (input) => {
		expect(() => normalizeRangeAddress(input)).toThrow('Invalid range format');
	});
});
