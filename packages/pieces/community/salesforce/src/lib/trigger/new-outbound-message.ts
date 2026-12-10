import {
    MarkdownVariant,
    Property,
    TriggerStrategy,
    createTrigger,
} from '@activepieces/pieces-framework';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { salesforceAuth } from '../..';
import { newOutboundMessageTriggerOutputSchema } from '../output-schemas';

export const newOutboundMessage = createTrigger({
    auth: salesforceAuth,
    name: 'new_outbound_message',
    classification: 'READ',
    displayName: 'New Outbound Message',
    description: 'Fires when Salesforce sends an outbound message to this flow.',
    aiMetadata: {
        description: 'Fires when Salesforce pushes an Outbound Message notification to this webhook, typically configured via a Workflow Rule or Flow action in Salesforce. The incoming SOAP XML payload is parsed and the event is the list of Notification objects in the delivery, each with its Id and the affected sObject fields (keys keep the sf: prefix, for example sf:Id). Requests that carry no notification, such as health checks or empty posts, start no run. The trigger does not send a SOAP acknowledgement and does not drop Salesforce resends. Requires the Salesforce Outbound Message endpoint to point at this trigger\'s webhook URL.',
    },
    outputSchema: newOutboundMessageTriggerOutputSchema,
    props: {
        setup: Property.MarkDown({
            variant: MarkdownVariant.INFO,
            value: [
                '1. In Salesforce Setup, open **Outbound Messages** and create one for your object.',
                '2. Set **Endpoint URL** to the URL below, pick the fields to send, and save.',
                '3. Send it from a record-triggered Flow (**Action: Outbound Message**).',
                '',
                '```text',
                '{{webhookUrl}}',
                '```',
            ].join('\n'),
        }),
    },
    sampleData: [
        {
            Id: '04lxx0000000007EAA',
            sObject: {
                'sf:Id': '001xx000003D8i1AAC',
                'sf:Name': 'New Account From Webhook',
            },
        },
    ],
    type: TriggerStrategy.WEBHOOK,
    async onEnable() {
        return;
    },
    async onDisable() {
        return;
    },
    async run(context) {
        const notifications = extractNotifications(decodeEntities(parseBody(context.payload.body)));
        return notifications.length === 0 ? [] : [notifications];
    },
});

function parseBody(body: unknown): unknown {
    if (typeof body === 'string') {
        return parseXml(body);
    }
    if (Buffer.isBuffer(body)) {
        return parseXml(body.toString('utf8'));
    }
    return body;
}

function parseXml(xml: string): unknown {
    const result = XMLValidator.validate(xml);
    if (result !== true) {
        return {};
    }
    return new XMLParser({ processEntities: false }).parse(xml);
}

function decodeEntities(value: unknown): unknown {
    if (typeof value === 'string') {
        return value.includes('&') ? value.replace(ENTITY_PATTERN, (match: string, body: string) => decodeEntity({ match, body })) : value;
    }
    if (Array.isArray(value)) {
        return value.map(decodeEntities);
    }
    if (isRecord(value)) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, decodeEntities(entry)]));
    }
    return value;
}

function decodeEntity({ match, body }: { match: string; body: string }): string {
    const named = NAMED_ENTITIES[body];
    if (named !== undefined) {
        return named;
    }
    const isHex = body[1] === 'x' || body[1] === 'X';
    const code = Number.parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
    if (!Number.isInteger(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        return match;
    }
    return String.fromCodePoint(code);
}

function extractNotifications(parsed: unknown): Record<string, unknown>[] {
    const envelope = pick({ value: parsed, keys: ['soapenv:Envelope', 'Envelope'] });
    const body = pick({ value: envelope, keys: ['soapenv:Body', 'Body'] });
    const container = pick({ value: body, keys: ['notifications'] });
    const notification = pick({ value: container, keys: ['Notification'] });
    const list = Array.isArray(notification) ? notification : [notification];
    return list.filter(isRecord);
}

function pick({ value, keys }: { value: unknown; keys: string[] }): unknown {
    if (!isRecord(value)) {
        return undefined;
    }
    for (const key of keys) {
        if (key in value) {
            return value[key];
        }
    }
    return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const ENTITY_PATTERN = /&(amp|lt|gt|quot|apos|#\d+|#[xX][0-9a-fA-F]+);/g;

const NAMED_ENTITIES: Record<string, string | undefined> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
};
