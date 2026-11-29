import {
    AppConnectionType,
    createMockActionContext,
    InputPropertyMap,
    StaticPropsValue,
} from '@activepieces/pieces-framework';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { countAction } from '../src/lib/actions/count-subscriber';
import { createCampaignAction } from '../src/lib/actions/create-campaign';
import { deleteAction } from '../src/lib/actions/delete-subscriber';
import { getListsAction } from '../src/lib/actions/get-brand-lists';
import { getBrandsAction } from '../src/lib/actions/get-brands';
import { statusAction } from '../src/lib/actions/get-subscription-status';
import { subscribeAction } from '../src/lib/actions/subscribe';
import { subscribeMultipleAction } from '../src/lib/actions/subscribe-multiple';
import { unsubscribeAction } from '../src/lib/actions/unsubscribe';
import { unsubscribeMultipleAction } from '../src/lib/actions/unsubscribe-multiple';
import { sendy } from '../src';
import { sendyAuth, SendyAuthType } from '../src/lib/auth';
import { sendyApi } from '../src/lib/api';
import { buildListDropdown } from '../src/lib/props';

const sendRequest = vi.fn();

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
    return {
        ...actual,
        httpClient: {
            sendRequest: (...args: unknown[]) => sendRequest(...args),
        },
    };
});

function respond(body: unknown) {
    sendRequest.mockResolvedValueOnce({ status: 200, headers: {}, body });
}

function sentRequest(index = 0) {
    return sendRequest.mock.calls[index][0];
}

function actionContext<Props extends InputPropertyMap>(propsValue: StaticPropsValue<Props>) {
    return { ...createMockActionContext<Props>({ propsValue }), auth: TEST_AUTH };
}

function validateAuth() {
    const { apiUrl, publicUrl } = createMockActionContext<InputPropertyMap>({ propsValue: {} }).server;
    return sendyAuth.validate?.({
        auth: TEST_AUTH.props,
        server: { apiUrl, publicUrl, mintOidcToken: async () => 'test-oidc-token' },
    });
}

beforeEach(() => {
    sendRequest.mockReset();
});

describe('subscribe', () => {
    it('leaves blank optional fields out of the request body', async () => {
        respond('true');

        await subscribeAction.run(
            actionContext<typeof subscribeAction.props>({
                list: 'list-1',
                email: 'jane@example.com',
                name: undefined,
                country: '',
                ipaddress: undefined,
                referrer: undefined,
                gdpr: true,
                silent: false,
            })
        );

        const body = sentRequest().body;
        expect(body).toEqual({
            list: 'list-1',
            email: 'jane@example.com',
            gdpr: true,
            silent: false,
            boolean: 'true',
            api_key: 'key-1',
            brand_id: '3',
        });
        expect(Object.values(body)).not.toContain('undefined');
    });

    it('accepts an empty Signup Page and sends a filled one', async () => {
        respond('true');

        await subscribeAction.run(
            actionContext<typeof subscribeAction.props>({
                list: 'list-1',
                email: 'jane@example.com',
                name: 'Jane Doe',
                country: 'US',
                ipaddress: '203.0.113.7',
                referrer: 'https://example.com/signup',
                gdpr: true,
                silent: false,
            })
        );

        expect(sentRequest().body).toMatchObject({
            name: 'Jane Doe',
            country: 'US',
            ipaddress: '203.0.113.7',
            referrer: 'https://example.com/signup',
        });
    });

    it('rejects a Signup Page that is not a URL', async () => {
        await expect(
            subscribeAction.run(
                actionContext<typeof subscribeAction.props>({
                    list: 'list-1',
                    email: 'jane@example.com',
                    name: undefined,
                    country: undefined,
                    ipaddress: undefined,
                    referrer: 'not a url',
                    gdpr: true,
                    silent: false,
                })
            )
        ).rejects.toThrow();
        expect(sendRequest).not.toHaveBeenCalled();
    });

    it('subscribes to every list without sending blank fields', async () => {
        respond('true');
        respond('true');

        await subscribeMultipleAction.run(
            actionContext<typeof subscribeMultipleAction.props>({
                lists: ['list-1', 'list-2'],
                email: 'jane@example.com',
                name: undefined,
                country: undefined,
                ipaddress: undefined,
                referrer: undefined,
                gdpr: true,
                silent: false,
            })
        );

        expect(sendRequest).toHaveBeenCalledTimes(2);
        expect(sentRequest(1).body.list).toBe('list-2');
        expect(sentRequest(1).body).not.toHaveProperty('name');
        expect(sentRequest(1).body).not.toHaveProperty('referrer');
    });
});

describe('create campaign', () => {
    it('omits blank optional fields', async () => {
        respond('Campaign created');

        await createCampaignAction.run(
            actionContext<typeof createCampaignAction.props>({
                fromName: 'Acme',
                fromEmail: 'news@example.com',
                replyTo: 'support@example.com',
                title: 'Newsletter',
                subject: 'News',
                html: '<p>Hi</p>',
                plainText: undefined,
                audienceInfo: undefined,
                lists: ['list-1'],
                excludeLists: [],
                segments: '',
                excludeSegments: '56',
                trackOpens: '1',
                trackClicks: '1',
                queryString: undefined,
                autoSend: false,
                schedule: undefined,
                timezone: undefined,
            })
        );

        const body = sentRequest().body;
        for (const key of ['plain_text', 'exclude_list_ids', 'segment_ids', 'query_string', 'schedule_date_time', 'schedule_timezone']) {
            expect(body).not.toHaveProperty(key);
        }
        expect(body.send_campaign).toBe('0');
    });
});

describe('api', () => {
    it('redacts the request body, which holds the API key, from HTTP errors', async () => {
        respond('true');

        await subscribeAction.run(
            actionContext<typeof subscribeAction.props>({
                list: 'list-1',
                email: 'jane@example.com',
                name: undefined,
                country: undefined,
                ipaddress: undefined,
                referrer: undefined,
                gdpr: true,
                silent: false,
            })
        );

        expect(sentRequest().redactBodyInErrors).toBe(true);
    });

    it('asks for hidden lists in the list dropdown', async () => {
        respond({ list1: { id: 'a', name: 'Hidden list' } });

        const result = await buildListDropdown(TEST_AUTH);

        expect(sentRequest().body.include_hidden).toBe('yes');
        expect(result.options).toEqual([{ label: 'Hidden list', value: 'a' }]);
    });
});

describe('api results', () => {
    it('keeps a plain-text true from Sendy as a successful result', async () => {
        respond(true);

        await expect(sendyApi.subscribe({ auth: TEST_AUTH, data: { list: 'l', email: 'a@b.co' } })).resolves.toEqual({
            success: true,
            text: true,
            data: [],
        });
    });

    it('reports a Sendy error message as unsuccessful', async () => {
        respond('Invalid email address.');

        await expect(sendyApi.unsubscribe({ auth: TEST_AUTH, data: { list: 'l', email: 'x' } })).resolves.toEqual({
            success: false,
            text: 'Invalid email address.',
            data: [],
        });
    });

    it('treats a numeric subscriber count as success', async () => {
        respond(42);

        await expect(sendyApi.count({ auth: TEST_AUTH, data: { list_id: 'l' } })).resolves.toEqual({
            success: true,
            text: 42,
            data: [],
        });
    });

    it('returns the values of a JSON object response as data', async () => {
        respond({ brand1: { id: '1', name: 'Acme' } });

        await expect(sendyApi.getBrands({ auth: TEST_AUTH })).resolves.toEqual({
            success: true,
            text: 'Success',
            data: [{ id: '1', name: 'Acme' }],
        });
    });
});

describe('auth', () => {
    it('accepts a brand that has no lists yet', async () => {
        respond('No lists found');

        await expect(validateAuth()).resolves.toEqual({ valid: true });
    });

    it('accepts the no-lists reply with a trailing period', async () => {
        respond('No lists found.');

        await expect(validateAuth()).resolves.toEqual({ valid: true });
    });

    it('accepts the prefixed no-lists reply', async () => {
        respond('Error: No lists found');

        await expect(validateAuth()).resolves.toEqual({ valid: true });
    });

    it('reports an unreachable domain in one line', async () => {
        sendRequest.mockRejectedValueOnce(new Error('{"status":502,"body":"<html>page</html>"}'));

        await expect(validateAuth()).resolves.toEqual({
            valid: false,
            error: 'Could not connect to Sendy ({"status":502,"body":"<html>page</html>"}). Please check the Sendy Domain and try again.',
        });
    });

    it('rejects a domain with a query or fragment', async () => {
        const { apiUrl, publicUrl } = createMockActionContext<InputPropertyMap>({ propsValue: {} }).server;

        await expect(
            sendyAuth.validate?.({
                auth: { ...TEST_AUTH.props, domain: 'https://sendy.example.com/?x=1' },
                server: { apiUrl, publicUrl, mintOidcToken: async () => 'test-oidc-token' },
            })
        ).resolves.toMatchObject({ valid: false });
        expect(sendRequest).not.toHaveBeenCalled();
    });

    it('rejects an invalid API key', async () => {
        respond('Invalid API key');

        await expect(validateAuth()).resolves.toMatchObject({ valid: false });
    });
});

describe('requests', () => {
    it('registers the ten actions', () => {
        expect(Object.keys(sendy.actions()).sort()).toEqual([
            'count_subscribers',
            'create_campaign',
            'delete_subscriber',
            'get_brand_lists',
            'get_brands',
            'get_subscription_status',
            'subscribe',
            'subscribe_multiple_lists',
            'unsubscribe',
            'unsubscribe_multiple',
        ]);
    });

    it('posts every action to its Sendy endpoint', async () => {
        const runs: { path: string; run: () => Promise<unknown> }[] = [
            { path: '/api/subscribers/active-subscriber-count.php', run: () => countAction.run(actionContext<typeof countAction.props>({ list: 'l' })) },
            { path: '/api/subscribers/delete.php', run: () => deleteAction.run(actionContext<typeof deleteAction.props>({ list: 'l', email: 'a@b.co' })) },
            { path: '/api/lists/get-lists.php', run: () => getListsAction.run(actionContext<typeof getListsAction.props>({ includeHidden: false })) },
            { path: '/api/brands/get-brands.php', run: () => getBrandsAction.run(actionContext<typeof getBrandsAction.props>({})) },
            { path: '/api/subscribers/subscription-status.php', run: () => statusAction.run(actionContext<typeof statusAction.props>({ list: 'l', email: 'a@b.co' })) },
            { path: '/unsubscribe', run: () => unsubscribeAction.run(actionContext<typeof unsubscribeAction.props>({ list: 'l', email: 'a@b.co' })) },
            { path: '/unsubscribe', run: () => unsubscribeMultipleAction.run(actionContext<typeof unsubscribeMultipleAction.props>({ lists: ['l'], email: 'a@b.co' })) },
        ];

        for (const { path, run } of runs) {
            sendRequest.mockReset();
            respond('true');
            await run();
            expect(sentRequest().method).toBe('POST');
            expect(sentRequest().url).toBe(`https://sendy.example.com${path}`);
        }
    });

    it('posts Create Campaign and Subscribe to Multiple Lists to their endpoints', async () => {
        respond('Campaign created');
        await createCampaignAction.run(
            actionContext<typeof createCampaignAction.props>({
                fromName: 'Acme',
                fromEmail: 'news@example.com',
                replyTo: 'support@example.com',
                title: 'Newsletter',
                subject: 'News',
                html: '<p>Hi</p>',
                plainText: undefined,
                audienceInfo: undefined,
                lists: ['list-1'],
                excludeLists: [],
                segments: '',
                excludeSegments: undefined,
                trackOpens: '1',
                trackClicks: '1',
                queryString: undefined,
                autoSend: false,
                schedule: undefined,
                timezone: undefined,
            })
        );
        expect(sentRequest().method).toBe('POST');
        expect(sentRequest().url).toBe('https://sendy.example.com/api/campaigns/create.php');

        sendRequest.mockReset();
        respond('true');
        await subscribeMultipleAction.run(
            actionContext<typeof subscribeMultipleAction.props>({
                lists: ['a'],
                email: 'jane@example.com',
                name: undefined,
                country: undefined,
                ipaddress: undefined,
                referrer: undefined,
                gdpr: false,
                silent: false,
            })
        );
        expect(sentRequest().url).toBe('https://sendy.example.com/subscribe');
    });

    it('ignores a trailing slash on the Sendy Domain', async () => {
        respond('true');

        await sendyApi.subscribe({
            auth: { ...TEST_AUTH, props: { ...TEST_AUTH.props, domain: 'https://sendy.example.com/' } },
            data: { list: 'l', email: 'a@b.co' },
        });

        expect(sentRequest().url).toBe('https://sendy.example.com/subscribe');
    });

    it('leaves whitespace-only and null values out of the body', async () => {
        respond('true');

        await sendyApi.subscribe({
            auth: TEST_AUTH,
            data: { list: 'l', email: 'a@b.co', name: ' ', country: null },
        });

        expect(sentRequest().body).not.toHaveProperty('name');
        expect(sentRequest().body).not.toHaveProperty('country');
    });

    it('does not read an HTML page that holds a 1 as success', async () => {
        respond('<html><body>Maintenance 2026-11-10</body></html>');

        await expect(sendyApi.subscribe({ auth: TEST_AUTH, data: { list: 'l', email: 'a@b.co' } })).resolves.toMatchObject({
            success: false,
        });
    });

    it('recognises every documented success reply', async () => {
        for (const reply of ['Campaign created', 'Campaign created and now sending', 'Campaign scheduled', 'Subscribed', 'Unsubscribed', 'Unconfirmed', 'Bounced', 'Soft bounced', 'Complained']) {
            sendRequest.mockReset();
            respond(reply);
            await expect(sendyApi.status({ auth: TEST_AUTH, data: { list_id: 'l', email: 'a@b.co' } })).resolves.toMatchObject({
                success: true,
            });
        }
    });

    it('shows no lists found as the dropdown placeholder for an empty brand', async () => {
        respond('No lists found');

        await expect(buildListDropdown(TEST_AUTH)).resolves.toEqual({
            options: [],
            disabled: true,
            placeholder: 'No lists found',
        });
    });

    it('replaces a long non-Sendy reply in the dropdown placeholder', async () => {
        respond(`<html>${'x'.repeat(200)}</html>`);

        await expect(buildListDropdown(TEST_AUTH)).resolves.toMatchObject({
            placeholder: 'Could not load lists. Check the connection.',
        });
    });

    it('treats a plain 1 as success', async () => {
        respond('1');

        await expect(sendyApi.subscribe({ auth: TEST_AUTH, data: { list: 'l', email: 'a@b.co' } })).resolves.toMatchObject({
            success: true,
        });
    });

    it('shows the Sendy error as the list dropdown placeholder', async () => {
        respond('Invalid API key');

        await expect(buildListDropdown(TEST_AUTH)).resolves.toEqual({
            options: [],
            disabled: true,
            placeholder: 'Invalid API key',
        });
    });
});

const TEST_AUTH: SendyAuthType = {
    type: AppConnectionType.CUSTOM_AUTH,
    props: { domain: 'https://sendy.example.com', apiKey: 'key-1', brandId: '3' },
};
