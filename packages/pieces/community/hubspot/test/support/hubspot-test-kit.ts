import { AppConnectionType, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { createMockActionContext, createMockPollingTriggerContext } from '../../../../framework/src/lib/test';
import { HubspotAuthValue } from '../../src/lib/auth';

function memoryStore({ initial = {} }: { initial?: Record<string, unknown> } = {}) {
	const data = new Map<string, string>(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]));
	return {
		data,
		put: async <T>(key: string, value: T): Promise<T> => {
			data.set(key, JSON.stringify(value));
			return value;
		},
		get: async <T>(key: string): Promise<T | null> => {
			const raw = data.get(key);
			return raw === undefined ? null : JSON.parse(raw);
		},
		delete: async (key: string): Promise<void> => {
			data.delete(key);
		},
	};
}

function storedNumber({ store, key }: { store: MemoryStore; key: string }): number {
	const raw = store.data.get(key);
	const value: unknown = raw === undefined ? undefined : JSON.parse(raw);
	if (typeof value !== 'number') {
		throw new Error(`store has no number at ${key}`);
	}
	return value;
}

function pollingContext({
	store,
	propsValue,
	isRepublish,
}: {
	store: Store;
	propsValue: Record<string, unknown>;
	isRepublish?: boolean;
}) {
	return {
		...createMockPollingTriggerContext({ propsValue }),
		auth: testAuth,
		store,
		files: createMockActionContext({ propsValue: {} }).files,
		isRepublish,
	};
}

function toRecord({ value }: { value: unknown }): Record<string, unknown> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new Error('expected an object');
	}
	return Object.fromEntries(Object.entries(value));
}

function field({ value, key }: { value: unknown; key: string }): unknown {
	return toRecord({ value })[key];
}

function textField({ value, key }: { value: unknown; key: string }): string {
	return String(field({ value, key }));
}

function propertiesOf({ value }: { value: unknown }): Record<string, unknown> {
	return toRecord({ value: field({ value, key: 'properties' }) });
}

function ids({ events }: { events: unknown[] }): string[] {
	return events.map((event) => textField({ value: event, key: 'id' }));
}

function jsonResponse({ body, status = 200 }: { body: unknown; status?: number }): Response {
	return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function requestUrl({ input }: { input: string | URL | Request }): URL {
	return new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url);
}

function isPollingTrigger<T extends { type: TriggerStrategy }>(trigger: T): trigger is Extract<T, { type: TriggerStrategy.POLLING }> {
	return trigger.type === TriggerStrategy.POLLING;
}

function pollingTrigger<T extends { type: TriggerStrategy }>({ trigger }: { trigger: T }): Extract<T, { type: TriggerStrategy.POLLING }> {
	if (!isPollingTrigger(trigger)) {
		throw new Error('expected a polling trigger');
	}
	return trigger;
}

function runAction({ action, propsValue }: { action: object; propsValue: Record<string, unknown> }): Promise<unknown> {
	const run: unknown = Reflect.get(action, 'run');
	if (typeof run !== 'function') {
		throw new Error('expected an action with run()');
	}
	return Promise.resolve(Reflect.apply(run, action, [{ ...createMockActionContext({ propsValue }), auth: testAuth, propsValue }]));
}

async function callPropFunction({ prop, fn, input, ctx = {} }: { prop: object; fn: 'props' | 'options'; input: Record<string, unknown>; ctx?: Record<string, unknown> }): Promise<unknown> {
	const target: unknown = Reflect.get(prop, fn);
	if (typeof target !== 'function') {
		throw new Error(`expected a prop with ${fn}()`);
	}
	return Reflect.apply(target, prop, [{ auth: testAuth, ...input }, ctx]);
}

async function dynamicForm({ prop, input = {} }: { prop: object; input?: Record<string, unknown> }): Promise<Record<string, { type: string | undefined }>> {
	const form = toRecord({ value: await callPropFunction({ prop, fn: 'props', input }) });
	return Object.fromEntries(Object.entries(form).map(([key, value]) => {
		const type = field({ value, key: 'type' });
		return [key, { type: typeof type === 'string' ? type : undefined }];
	}));
}

async function dropdownOptions({ prop, input = {}, searchValue }: { prop: object; input?: Record<string, unknown>; searchValue?: string }): Promise<{ options: unknown[] | undefined; disabled: unknown; placeholder: unknown }> {
	const state = toRecord({ value: await callPropFunction({ prop, fn: 'options', input, ctx: searchValue === undefined ? {} : { searchValue } }) });
	return { options: Array.isArray(state['options']) ? state['options'] : undefined, disabled: state['disabled'], placeholder: state['placeholder'] };
}

const testAuth: HubspotAuthValue = {
	type: AppConnectionType.OAUTH2,
	access_token: 'token',
	refresh_token: 'refresh',
	token_type: 'Bearer',
	client_id: 'client',
	client_secret: 'secret',
	redirect_url: 'https://example.com/redirect',
	claimed_at: 0,
	scope: 'crm.objects.contacts.read',
	token_url: 'https://api.hubapi.com/oauth/v1/token',
	props: {},
	data: {},
};

export const hubspotTestKit = {
	memoryStore,
	storedNumber,
	pollingContext,
	toRecord,
	field,
	textField,
	propertiesOf,
	ids,
	jsonResponse,
	requestUrl,
	pollingTrigger,
	runAction,
	callPropFunction,
	dynamicForm,
	dropdownOptions,
	testAuth,
};

export type MemoryStore = ReturnType<typeof memoryStore>;
