import { describe, expect, it } from 'vitest';
import { dimoWebhooks } from '../src/lib/common/webhooks';

const VEHICLE_DID = 'did:erc721:137:0xbA5738a18d83D41847dfFbDC6101d37C69c9B0cF:12345';

const cloudEvent = {
	id: '2xrHDmd5kxlpZSTuVyAN5LvCCvF',
	subject: VEHICLE_DID,
	data: {
		assetDID: VEHICLE_DID,
		signal: {
			name: 'speed',
			value: 25,
			timestamp: '2025-05-07T22:50:23Z',
			source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
			producer: 'did:erc721:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA:31700',
		},
	},
};

const flatBody = {
	tokenId: 17,
	timestamp: '2025-05-07T22:50:23Z',
	name: 'speed',
	valueNumber: 65.5,
	valueString: '',
	source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
	producer: 'did:nft:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA_31700',
	cloudEventId: '2wmskfxoQk8r4chUZCat7tSnJLN',
};

describe('parseSignalPayload', () => {
	it('reads a CloudEvent delivery', () => {
		expect(dimoWebhooks.parseSignalPayload({ body: cloudEvent })).toEqual({
			tokenId: 12345,
			timestamp: '2025-05-07T22:50:23Z',
			name: 'speed',
			valueNumber: 25,
			valueString: '',
			source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
			producer: 'did:erc721:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA:31700',
			cloudEventId: '2xrHDmd5kxlpZSTuVyAN5LvCCvF',
		});
	});

	it('strips the vss prefix and falls back to the subject', () => {
		const body = {
			...cloudEvent,
			data: { signal: { ...cloudEvent.data.signal, name: 'vss.speed' } },
		};
		expect(dimoWebhooks.parseSignalPayload({ body })).toMatchObject({
			tokenId: 12345,
			name: 'speed',
		});
	});

	it('accepts a flat legacy body', () => {
		expect(dimoWebhooks.parseSignalPayload({ body: flatBody })).toEqual(flatBody);
	});

	it('rejects a value that is not a number', () => {
		const body = {
			...cloudEvent,
			data: { ...cloudEvent.data, signal: { ...cloudEvent.data.signal, value: '25' } },
		};
		expect(dimoWebhooks.parseSignalPayload({ body })).toBeNull();
	});

	it.each([null, undefined, 'speed', 25, []])('rejects the non-object %j', (body) => {
		expect(dimoWebhooks.parseSignalPayload({ body })).toBeNull();
	});

	it('rejects a delivery without a vehicle DID', () => {
		const body = { id: cloudEvent.id, data: { signal: cloudEvent.data.signal } };
		expect(dimoWebhooks.parseSignalPayload({ body })).toBeNull();
	});
});

describe('metric names', () => {
	it('prefixes a signal with vss', () => {
		expect(dimoWebhooks.signalMetricName({ field: 'speed' })).toBe('vss.speed');
	});

	it.each([
		['ExtremeBraking', 'behavior.extremeBraking'],
		['HarshAcceleration', 'behavior.harshAcceleration'],
		['HarshBraking', 'behavior.harshBraking'],
		['HarshCornering', 'behavior.harshCornering'],
	])('names the %s event', (eventType, metricName) => {
		expect(dimoWebhooks.eventMetricName({ eventType })).toBe(metricName);
	});
});
