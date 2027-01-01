import { describe, expect, it } from 'vitest';
import { dimoTelemetry } from '../src/lib/common/telemetry';

describe('flattenLocation', () => {
	it('moves the coordinates onto each row', () => {
		const response = {
			data: {
				signals: [
					{
						timestamp: '2026-07-07T00:00:00Z',
						speed: 25,
						currentLocationCoordinates: { latitude: 40.7, longitude: -74 },
					},
				],
			},
		};
		expect(dimoTelemetry.flattenLocation({ response })).toEqual({
			data: {
				signals: [
					{
						timestamp: '2026-07-07T00:00:00Z',
						speed: 25,
						currentLocationLatitude: 40.7,
						currentLocationLongitude: -74,
					},
				],
			},
		});
	});

	it('returns null coordinates when a row has none', () => {
		const response = {
			data: {
				signals: [
					{ speed: 25, currentLocationCoordinates: null },
					{ speed: 30 },
				],
			},
		};
		expect(dimoTelemetry.flattenLocation({ response })).toEqual({
			data: {
				signals: [
					{ speed: 25, currentLocationLatitude: null, currentLocationLongitude: null },
					{ speed: 30, currentLocationLatitude: null, currentLocationLongitude: null },
				],
			},
		});
	});

	it('returns an error envelope as is', () => {
		const response = { errors: [{ message: 'unauthorized' }], data: null };
		expect(dimoTelemetry.flattenLocation({ response })).toBe(response);
	});
});
