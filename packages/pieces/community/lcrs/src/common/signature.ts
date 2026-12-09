// Vérification de la signature des envois (015, R13) : reprise TypeScript du calcul de référence
// `integrations/shared/verify-signature.mjs`, jouée contre `shared/fixtures/events/`. Activepieces
// peut donner le corps brut en texte, en octets ou en Buffer sérialisé (`{ type, data }`).
//
// `Lcrs-Signature: t=<horodatage>,v1=<hex>` : HMAC-SHA256(secret, `<t>.<corps brut>`), comparé en
// temps constant ; horodatage écarté de plus de 5 minutes refusé ; deux valeurs `v1` possibles
// (renouvellement du secret, jamais pour un webhook d'outil).
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SIGNATURE_HEADER = 'Lcrs-Signature';
export const TOLERANCE_SECONDS = 300;

export type SignatureFailure =
	| 'missing_secret'
	| 'missing_body'
	| 'missing_header'
	| 'malformed_header'
	| 'stale_timestamp'
	| 'mismatch';

export interface SignatureCheck {
	valid: boolean;
	reason?: SignatureFailure;
	timestamp?: number;
}

/** `t` et valeurs `v1` d'un en-tête. */
export function parseSignatureHeader(value: unknown): { timestamp?: number; signatures: string[] } {
	let timestamp: number | undefined;
	const signatures: string[] = [];
	for (const part of String(value ?? '').split(',')) {
		const separator = part.indexOf('=');
		if (separator === -1) {
			continue;
		}
		const key = part.slice(0, separator).trim();
		const item = part.slice(separator + 1).trim();
		if (key === 't' && /^\d{1,12}$/.test(item)) {
			timestamp = Number(item);
		} else if (key === 'v1' && /^[0-9a-f]{64}$/i.test(item)) {
			signatures.push(item.toLowerCase());
		}
	}
	return { timestamp, signatures };
}

export function bytesOf(rawBody: unknown): Buffer | undefined {
	if (typeof rawBody === 'string') {
		return Buffer.from(rawBody, 'utf8');
	}
	if (rawBody instanceof Uint8Array) {
		return Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
	}
	// Buffer passé par une file de travaux (JSON) : `{ "type": "Buffer", "data": [...] }`.
	if (typeof rawBody === 'object' && rawBody !== null) {
		const serialized = rawBody as { type?: unknown; data?: unknown };
		if (serialized.type === 'Buffer' && Array.isArray(serialized.data) && serialized.data.every((b) => Number.isInteger(b) && b >= 0 && b < 256)) {
			return Buffer.from(serialized.data as number[]);
		}
	}
	return undefined;
}

/** Vérifie un envoi ; `now` en secondes Unix. */
export function verifySignature(input: {
	rawBody: unknown;
	header: unknown;
	secret: unknown;
	now?: number;
	tolerance?: number;
}): SignatureCheck {
	const { rawBody, header, secret } = input;
	const now = input.now ?? Math.floor(Date.now() / 1000);
	const tolerance = input.tolerance ?? TOLERANCE_SECONDS;
	if (typeof secret !== 'string' || secret === '') {
		return { valid: false, reason: 'missing_secret' };
	}
	const bytes = bytesOf(rawBody);
	if (bytes === undefined) {
		return { valid: false, reason: 'missing_body' };
	}
	if (typeof header !== 'string' || header.trim() === '') {
		return { valid: false, reason: 'missing_header' };
	}
	const { timestamp, signatures } = parseSignatureHeader(header);
	if (timestamp === undefined || signatures.length === 0) {
		return { valid: false, reason: 'malformed_header' };
	}
	if (Math.abs(now - timestamp) > tolerance) {
		return { valid: false, reason: 'stale_timestamp', timestamp };
	}
	const expected = createHmac('sha256', secret).update(`${timestamp}.`, 'utf8').update(bytes).digest();
	const matches = signatures.some((signature) => {
		const candidate = Buffer.from(signature, 'hex');
		return candidate.length === expected.length && timingSafeEqual(candidate, expected);
	});
	return matches ? { valid: true, timestamp } : { valid: false, reason: 'mismatch', timestamp };
}
