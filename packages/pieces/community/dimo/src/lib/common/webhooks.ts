import { WebhookPayload } from './types';

const SIGNAL_PREFIX = 'vss.';
const EVENT_PREFIX = 'behavior.';

function signalMetricName({ field }: { field: string }): string {
	return `${SIGNAL_PREFIX}${field}`;
}

function eventMetricName({ eventType }: { eventType: string }): string {
	return `${EVENT_PREFIX}${eventType.charAt(0).toLowerCase()}${eventType.slice(1)}`;
}

function parseSignalPayload({ body }: { body: unknown }): WebhookPayload | null {
	if (!isRecord(body)) {
		return null;
	}
	const data = body['data'];
	if (isRecord(data) && isRecord(data['signal'])) {
		const signal = data['signal'];
		return toPayload({
			tokenId: tokenIdFromDid({ did: data['assetDID'] ?? body['subject'] }),
			value: signal['value'],
			name: signal['name'],
			valueString: '',
			timestamp: signal['timestamp'],
			source: signal['source'],
			producer: signal['producer'],
			cloudEventId: body['id'],
		});
	}
	return toPayload({
		tokenId: body['tokenId'],
		value: body['valueNumber'],
		name: body['name'],
		valueString: body['valueString'],
		timestamp: body['timestamp'],
		source: body['source'],
		producer: body['producer'],
		cloudEventId: body['cloudEventId'],
	});
}

function toPayload({
	tokenId,
	value,
	name,
	valueString,
	timestamp,
	source,
	producer,
	cloudEventId,
}: SignalFields): WebhookPayload | null {
	if (typeof value !== 'number' || typeof tokenId !== 'number' || !Number.isFinite(tokenId)) {
		return null;
	}
	return {
		tokenId,
		timestamp: toText(timestamp),
		name: toText(name).replace(SIGNAL_PREFIX, ''),
		valueNumber: value,
		valueString: toText(valueString),
		source: toText(source),
		producer: toText(producer),
		cloudEventId: toText(cloudEventId),
	};
}

function tokenIdFromDid({ did }: { did: unknown }): number | null {
	const lastPart = toText(did).split(':').pop() ?? '';
	return /^\d+$/.test(lastPart) ? Number(lastPart) : null;
}

function toText(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const dimoWebhooks = {
	signalMetricName,
	eventMetricName,
	parseSignalPayload,
};

type SignalFields = {
	tokenId: unknown;
	value: unknown;
	name: unknown;
	valueString: unknown;
	timestamp: unknown;
	source: unknown;
	producer: unknown;
	cloudEventId: unknown;
};
