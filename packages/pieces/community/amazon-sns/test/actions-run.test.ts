import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CreateTopicCommand,
  DeleteTopicCommand,
  GetSubscriptionAttributesCommand,
  GetTopicAttributesCommand,
  ListSubscriptionsByTopicCommand,
  ListSubscriptionsCommand,
  ListTopicsCommand,
  PublishCommand,
  SetSubscriptionAttributesCommand,
  SubscribeCommand,
  UnsubscribeCommand,
} from '@aws-sdk/client-sns';

const snsMock = vi.hoisted(() => {
  const sent: unknown[] = [];
  const responses: unknown[] = [];
  return { sent, responses };
});

vi.mock('../src/lib/common/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/common/client')>();
  return {
    ...actual,
    createSnsClient: async () => ({
      client: {
        send: async (command: unknown) => {
          snsMock.sent.push(command);
          const next = snsMock.responses.shift();
          if (next instanceof Error) {
            throw next;
          }
          return next ?? {};
        },
      },
      sdk: await import('@aws-sdk/client-sns'),
    }),
  };
});

import { sendSmsAction } from '../src/lib/actions/send-sms';
import { subscribeAction } from '../src/lib/actions/subscribe';
import { listSubscriptionsAction } from '../src/lib/actions/list-subscriptions';
import { listTopicsAction } from '../src/lib/actions/list-topics';
import { createTopicAction } from '../src/lib/actions/create-topic';
import { getTopicAction } from '../src/lib/actions/get-topic';
import { deleteTopicAction } from '../src/lib/actions/delete-topic';
import {
  normalizeAttributeValue,
  setSubscriptionAttributeAction,
} from '../src/lib/actions/set-subscription-attribute';
import { assertConfirmedArn, unsubscribeAction } from '../src/lib/actions/unsubscribe';
import { buildMessageAttributes, sendMessageAction, validateSubject } from '../src/lib/actions/send-message';
import { validateSmsMessage } from '../src/lib/actions/send-sms';
import {
  collectPages,
  normalizeEndpoint,
  requireSubscriptionArn,
  requireTopicArn,
  SNS_SEARCH_SCAN_BUDGET,
} from '../src/lib/common/client';
import { mapSnsError } from '../src/lib/common/errors';
import { matchesSearch, parseYesNo, subscriptionDropdown, topicDropdown } from '../src/lib/common/props';
import { amazonSnsAuth } from '../src/lib/auth';

const auth = {
  props: { accessKeyId: 'AKIA', secretAccessKey: 'secret', region: 'us-east-1', endpoint: '' },
};

const TOPIC = 'arn:aws:sns:us-east-1:123456789012:orders';
const SUB = `${TOPIC}:11111111-2222-3333-4444-555555555555`;

function runContext({ propsValue }: { propsValue: Record<string, unknown> }) {
  return { auth, propsValue };
}

function dropdownContext({ searchValue }: { searchValue?: string }) {
  return {
    searchValue,
    server: { apiUrl: '', publicUrl: '', token: '' },
    project: { id: 'p', externalId: async () => undefined },
    flows: { current: { id: 'f', version: { id: 'v' } }, list: async () => ({ data: [], next: null, previous: null }) },
    connections: { get: async () => null },
    files: { write: async () => '' },
    store: {},
  };
}

function awsError({ name, message }: { name: string; message: string }): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

function sentAt({ index }: { index: number }): unknown {
  return snsMock.sent[index];
}

beforeEach(() => {
  snsMock.sent.length = 0;
  snsMock.responses.length = 0;
});

describe('send sms run', () => {
  it('publishes to the phone number with the SMS attributes', async () => {
    snsMock.responses.push({ MessageId: 'sms-1' });
    const output = await sendSmsAction.run(
      runContext({
        propsValue: { phone_number: '+1 (415) 555-0123', message: 'code 1234', sms_type: 'Transactional', sender_id: 'ACME' },
      })
    );
    expect(output).toEqual({ message_id: 'sms-1', phone_number: '+14155550123' });
    expect(snsMock.sent).toHaveLength(1);
    expect(sentAt({ index: 0 })).toBeInstanceOf(PublishCommand);
    expect(sentAt({ index: 0 })).toMatchObject({
      input: {
        PhoneNumber: '+14155550123',
        Message: 'code 1234',
        MessageAttributes: {
          'AWS.SNS.SMS.SMSType': { DataType: 'String', StringValue: 'Transactional' },
          'AWS.SNS.SMS.SenderID': { DataType: 'String', StringValue: 'ACME' },
        },
      },
    });
  });

  it('rejects an unknown SMS type before calling SNS', async () => {
    await expect(
      sendSmsAction.run(runContext({ propsValue: { phone_number: '+14155550123', message: 'x', sms_type: 'Bulk' } }))
    ).rejects.toThrow('Transactional or Promotional');
    expect(snsMock.sent).toHaveLength(0);
  });
});

describe('subscribe run', () => {
  it('subscribes and reads the pending status', async () => {
    snsMock.responses.push({ SubscriptionArn: SUB }, { Attributes: { PendingConfirmation: 'true' } });
    const output = await subscribeAction.run(
      runContext({
        propsValue: {
          topic_arn: TOPIC,
          protocol: 'sqs',
          endpoint: ' arn:aws:sqs:us-east-1:999999999999:q ',
          filter_policy: '{"a":["b"]}',
          raw_message_delivery: 'yes',
        },
      })
    );
    expect(output).toEqual({
      subscription_arn: SUB,
      pending_confirmation: true,
      pending_confirmation_error: null,
      topic_arn: TOPIC,
      protocol: 'sqs',
      endpoint: 'arn:aws:sqs:us-east-1:999999999999:q',
    });
    expect(sentAt({ index: 0 })).toBeInstanceOf(SubscribeCommand);
    expect(sentAt({ index: 0 })).toMatchObject({
      input: {
        TopicArn: TOPIC,
        Protocol: 'sqs',
        Endpoint: 'arn:aws:sqs:us-east-1:999999999999:q',
        Attributes: { FilterPolicy: '{"a":["b"]}', RawMessageDelivery: 'true' },
        ReturnSubscriptionArn: true,
      },
    });
    expect(sentAt({ index: 1 })).toBeInstanceOf(GetSubscriptionAttributesCommand);
    expect(sentAt({ index: 1 })).toMatchObject({ input: { SubscriptionArn: SUB } });
  });

  it('returns null pending status when the lookup fails', async () => {
    snsMock.responses.push({ SubscriptionArn: SUB }, awsError({ name: 'AuthorizationErrorException', message: 'denied' }));
    const output = await subscribeAction.run(
      runContext({ propsValue: { topic_arn: TOPIC, protocol: 'email', endpoint: 'a@b.c' } })
    );
    expect(output).toMatchObject({
      subscription_arn: SUB,
      pending_confirmation: null,
      pending_confirmation_error:
        'Amazon SNS get subscription attributes failed: the IAM user is not allowed to perform this operation (AuthorizationErrorException: denied)',
    });
    expect(snsMock.sent).toHaveLength(2);
  });

  it('returns a null pending confirmation error when the lookup succeeds', async () => {
    snsMock.responses.push({ SubscriptionArn: SUB }, { Attributes: { PendingConfirmation: 'true' } });
    const output = await subscribeAction.run(
      runContext({ propsValue: { topic_arn: TOPIC, protocol: 'email', endpoint: 'a@b.c' } })
    );
    expect(output).toMatchObject({ pending_confirmation: true, pending_confirmation_error: null });
  });

  it('describes the pending confirmation error in the output schema', () => {
    const field = (subscribeAction.outputSchema?.fields ?? []).find((f) => f.key === 'pending_confirmation_error');
    expect(field?.description).toContain('sns:GetSubscriptionAttributes');
  });

  it('reads a mapped boolean true as Raw Message Delivery yes', async () => {
    snsMock.responses.push({ SubscriptionArn: SUB }, { Attributes: { PendingConfirmation: 'false' } });
    await subscribeAction.run(
      runContext({ propsValue: { topic_arn: TOPIC, protocol: 'sqs', endpoint: 'arn:aws:sqs:us-east-1:1:q', raw_message_delivery: true } })
    );
    expect(sentAt({ index: 0 })).toMatchObject({ input: { Attributes: { RawMessageDelivery: 'true' } } });
  });

  it('mentions cross-account confirmation in its descriptions', () => {
    expect(subscribeAction.aiMetadata?.description).toContain('different AWS account');
    const field = (subscribeAction.outputSchema?.fields ?? []).find((f) => f.key === 'pending_confirmation');
    expect(field?.description).toContain('another AWS account');
  });
});

describe('list subscriptions run', () => {
  it('lists by topic with ListSubscriptionsByTopic', async () => {
    snsMock.responses.push(
      { Subscriptions: [{ SubscriptionArn: SUB, TopicArn: TOPIC, Protocol: 'email', Endpoint: 'a@b.c', Owner: '1' }], NextToken: 'n' },
      { Subscriptions: [{ SubscriptionArn: 'PendingConfirmation', TopicArn: TOPIC, Protocol: 'email', Endpoint: 'c@d.e' }] }
    );
    const output = await listSubscriptionsAction.run(runContext({ propsValue: { topic_arn: ` ${TOPIC} ` } }));
    expect(output.count).toBe(2);
    expect(output.subscriptions[1]).toMatchObject({ subscription_arn: null, status: 'pending_confirmation' });
    expect(sentAt({ index: 0 })).toBeInstanceOf(ListSubscriptionsByTopicCommand);
    expect(sentAt({ index: 0 })).toMatchObject({ input: { TopicArn: TOPIC, NextToken: undefined } });
    expect(sentAt({ index: 1 })).toBeInstanceOf(ListSubscriptionsByTopicCommand);
    expect(sentAt({ index: 1 })).toMatchObject({ input: { TopicArn: TOPIC, NextToken: 'n' } });
  });

  it('lists all subscriptions with ListSubscriptions when no topic is set', async () => {
    snsMock.responses.push({ Subscriptions: [{ SubscriptionArn: SUB, TopicArn: TOPIC }] });
    const output = await listSubscriptionsAction.run(runContext({ propsValue: { topic_arn: '' } }));
    expect(output.count).toBe(1);
    expect(sentAt({ index: 0 })).toBeInstanceOf(ListSubscriptionsCommand);
    expect(sentAt({ index: 0 })).toMatchObject({ input: { NextToken: undefined } });
  });

  it('suggests a topic filter only when no topic is set', async () => {
    const page = { Subscriptions: Array.from({ length: 1000 }, () => ({ SubscriptionArn: SUB })), NextToken: 'more' };
    snsMock.responses.push(page);
    await expect(listSubscriptionsAction.run(runContext({ propsValue: {} }))).rejects.toThrow('narrow the request by choosing a Topic');
    snsMock.responses.push(page);
    const error = await listSubscriptionsAction.run(runContext({ propsValue: { topic_arn: TOPIC } })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toContain('clean up unused subscriptions of this topic');
    expect(String(error)).not.toContain('narrow');
  });

  it('says it fails above 1000 instead of up to 1000', () => {
    expect(listSubscriptionsAction.description).toContain('Fails when there are more than 1000');
    expect(listSubscriptionsAction.description).not.toContain('up to 1000');
  });
});

describe('list topics cap', () => {
  it('gives agent-usable advice without dropdown hints', async () => {
    snsMock.responses.push({ Topics: Array.from({ length: 1000 }, () => ({ TopicArn: TOPIC })), NextToken: 'more' });
    await expect(listTopicsAction.run(runContext({ propsValue: {} }))).rejects.toThrow(
      new Error(
        'This account has more than 1000 topics in this region. Use the topic ARN directly (for example in Get Topic or Send Message) or delete unused topics.'
      )
    );
  });

  it('says it fails above 1000 instead of up to 1000', () => {
    expect(listTopicsAction.description).toContain('more than 1000 topics');
    expect(listTopicsAction.description).not.toContain('up to 1000');
  });
});

describe('create topic run', () => {
  it('creates a FIFO topic with attributes', async () => {
    snsMock.responses.push({ TopicArn: 'arn:aws:sns:us-east-1:1:o.fifo' });
    const output = await createTopicAction.run(
      runContext({ propsValue: { name: ' o.fifo ', fifo: 'yes', content_based_deduplication: 'yes', display_name: 'Orders' } })
    );
    expect(output).toEqual({ topic_arn: 'arn:aws:sns:us-east-1:1:o.fifo', name: 'o.fifo', is_fifo: true });
    expect(sentAt({ index: 0 })).toBeInstanceOf(CreateTopicCommand);
    expect(sentAt({ index: 0 })).toMatchObject({
      input: { Name: 'o.fifo', Attributes: { FifoTopic: 'true', ContentBasedDeduplication: 'true', DisplayName: 'Orders' } },
    });
  });

  it('creates a standard topic without attributes', async () => {
    snsMock.responses.push({ TopicArn: TOPIC });
    await createTopicAction.run(runContext({ propsValue: { name: 'orders', fifo: 'no' } }));
    expect(sentAt({ index: 0 })).toBeInstanceOf(CreateTopicCommand);
    expect(sentAt({ index: 0 })).toMatchObject({ input: { Name: 'orders', Attributes: undefined } });
  });

  it('reads mapped true and "True" as yes', async () => {
    snsMock.responses.push({ TopicArn: 'arn:aws:sns:us-east-1:1:o.fifo' });
    await createTopicAction.run(
      runContext({ propsValue: { name: 'o.fifo', fifo: true, content_based_deduplication: ' True ' } })
    );
    expect(sentAt({ index: 0 })).toMatchObject({
      input: { Attributes: { FifoTopic: 'true', ContentBasedDeduplication: 'true' } },
    });
  });

  it('rejects an unknown yes/no value naming the field', async () => {
    await expect(createTopicAction.run(runContext({ propsValue: { name: 'o', fifo: 'maybe' } }))).rejects.toThrow(
      'FIFO Topic must be Yes or No'
    );
    expect(snsMock.sent).toHaveLength(0);
  });
});

describe('get topic run', () => {
  it('reads topic attributes', async () => {
    snsMock.responses.push({ Attributes: { TopicArn: TOPIC, Owner: '123456789012', SubscriptionsConfirmed: '2' } });
    const output = await getTopicAction.run(runContext({ propsValue: { topic_arn: TOPIC } }));
    expect(output).toMatchObject({ topic_arn: TOPIC, name: 'orders', owner: '123456789012', subscriptions_confirmed: 2 });
    expect(sentAt({ index: 0 })).toBeInstanceOf(GetTopicAttributesCommand);
    expect(sentAt({ index: 0 })).toMatchObject({ input: { TopicArn: TOPIC } });
  });

  it('says to try again on a read timeout', async () => {
    snsMock.responses.push(awsError({ name: 'TimeoutError', message: 'slow' }));
    const error = await getTopicAction.run(runContext({ propsValue: { topic_arn: TOPIC } })).catch((e: unknown) => e);
    expect(String(error)).toContain('Try again.');
    expect(String(error)).not.toContain('write');
  });
});

describe('delete topic run', () => {
  it('deletes the topic', async () => {
    const output = await deleteTopicAction.run(runContext({ propsValue: { topic_arn: ` ${TOPIC}` } }));
    expect(output).toEqual({ deleted: true, topic_arn: TOPIC });
    expect(sentAt({ index: 0 })).toBeInstanceOf(DeleteTopicCommand);
    expect(sentAt({ index: 0 })).toMatchObject({ input: { TopicArn: TOPIC } });
  });

  it('warns that a timed-out delete may have been applied', async () => {
    snsMock.responses.push(awsError({ name: 'TimeoutError', message: 'slow' }));
    await expect(deleteTopicAction.run(runContext({ propsValue: { topic_arn: TOPIC } }))).rejects.toThrow(
      'A write may still have been applied.'
    );
  });
});

describe('set subscription attribute run', () => {
  it('sets the attribute', async () => {
    const output = await setSubscriptionAttributeAction.run(
      runContext({ propsValue: { subscription_arn: SUB, attribute: 'RawMessageDelivery', value: ' TRUE ' } })
    );
    expect(output).toEqual({ subscription_arn: SUB, attribute: 'RawMessageDelivery', value: 'true' });
    expect(sentAt({ index: 0 })).toBeInstanceOf(SetSubscriptionAttributesCommand);
    expect(sentAt({ index: 0 })).toMatchObject({
      input: { SubscriptionArn: SUB, AttributeName: 'RawMessageDelivery', AttributeValue: 'true' },
    });
  });

  it.each([' {} ', '', '   '])('sends {} as FilterPolicy to remove the filter policy for %j', async (value) => {
    const output = await setSubscriptionAttributeAction.run(
      runContext({ propsValue: { subscription_arn: SUB, attribute: 'FilterPolicy', value } })
    );
    expect(output).toEqual({ subscription_arn: SUB, attribute: 'FilterPolicy', value: '{}' });
    expect(sentAt({ index: 0 })).toBeInstanceOf(SetSubscriptionAttributesCommand);
    expect(sentAt({ index: 0 })).toMatchObject({
      input: { SubscriptionArn: SUB, AttributeName: 'FilterPolicy', AttributeValue: '{}' },
    });
  });

  it('removes the filter policy for a mapped null value', async () => {
    await setSubscriptionAttributeAction.run(
      runContext({ propsValue: { subscription_arn: SUB, attribute: 'FilterPolicy', value: null } })
    );
    expect(sentAt({ index: 0 })).toMatchObject({ input: { AttributeValue: '{}' } });
  });

  it('keeps validating other values', () => {
    expect(normalizeAttributeValue({ attribute: 'FilterPolicy', value: '{"a":["b"]}' })).toBe('{"a":["b"]}');
    expect(normalizeAttributeValue({ attribute: 'DeliveryPolicy', value: '{}' })).toBe('{}');
    expect(normalizeAttributeValue({ attribute: 'FilterPolicy', value: '' })).toBe('{}');
    expect(() => normalizeAttributeValue({ attribute: 'FilterPolicy', value: '[1]' })).toThrow('JSON object');
  });

  it('documents {} or an empty value as the way to remove the filter policy', () => {
    const text = 'send {} or an empty value as FilterPolicy to remove the filter policy';
    expect(setSubscriptionAttributeAction.aiMetadata?.description).toContain(text);
    expect(setSubscriptionAttributeAction.props.value.description).toContain(text);
  });

  it('matches the empty-ARN error in its help and aiMetadata', () => {
    const description = setSubscriptionAttributeAction.aiMetadata?.description ?? '';
    const help = setSubscriptionAttributeAction.props.subscription_arn.description ?? '';
    for (const text of [description, help]) {
      expect(text).toContain('List Subscriptions returns null for pending or deleted');
      expect(text).not.toContain('for a pending one');
      expect(text).not.toContain('cannot be changed');
    }
    expect(description).toContain('map the ARN of a confirmed subscription');
  });

  it.each([null, undefined, '', '  '])('rejects an empty subscription ARN (%s)', async (value) => {
    await expect(
      setSubscriptionAttributeAction.run(
        runContext({ propsValue: { subscription_arn: value, attribute: 'RawMessageDelivery', value: 'true' } })
      )
    ).rejects.toThrow(
      'Subscription ARN is empty. Pick a subscription or map the ARN of a confirmed subscription (List Subscriptions returns null for pending or deleted ones).'
    );
    expect(snsMock.sent).toHaveLength(0);
  });
});

describe('unsubscribe run', () => {
  it('unsubscribes a confirmed subscription', async () => {
    const output = await unsubscribeAction.run(runContext({ propsValue: { subscription_arn: ` ${SUB} ` } }));
    expect(output).toEqual({ unsubscribed: true, subscription_arn: SUB });
    expect(sentAt({ index: 0 })).toBeInstanceOf(UnsubscribeCommand);
    expect(sentAt({ index: 0 })).toMatchObject({ input: { SubscriptionArn: SUB } });
  });

  it('maps AWS errors', async () => {
    snsMock.responses.push(awsError({ name: 'AuthorizationErrorException', message: 'denied' }));
    await expect(unsubscribeAction.run(runContext({ propsValue: { subscription_arn: SUB } }))).rejects.toThrow(
      'Amazon SNS unsubscribe failed: the IAM user is not allowed'
    );
  });

  it.each([null, undefined, ''])('rejects an empty subscription ARN (%s)', async (value) => {
    await expect(unsubscribeAction.run(runContext({ propsValue: { subscription_arn: value } }))).rejects.toThrow(
      'Subscription ARN is empty. Pick a subscription or map the ARN of a confirmed subscription (List Subscriptions returns null for pending or deleted ones).'
    );
    expect(snsMock.sent).toHaveLength(0);
  });

  it('describes pending cleanup without a number of days', () => {
    expect(unsubscribeAction.aiMetadata?.description).toContain('automatically after a while');
    expect(unsubscribeAction.aiMetadata?.description).not.toMatch(/\d+ days/);
  });
});

describe('requireSubscriptionArn', () => {
  it('trims a real ARN', () => {
    expect(requireSubscriptionArn({ value: ` ${SUB} ` })).toBe(SUB);
  });
});

describe('dropdown search', () => {
  const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
  const subscription = subscriptionDropdown({ description: 'd' });

  it('opens both dropdowns to search', () => {
    expect(topic.refreshOnSearch).toBe(true);
    expect(subscription.refreshOnSearch).toBe(true);
  });

  it('filters topics by name or ARN, case-insensitively, before the cap', async () => {
    for (let page = 0; page < 12; page++) {
      snsMock.responses.push({
        Topics: Array.from({ length: 100 }, (_, i) => ({ TopicArn: `arn:aws:sns:us-east-1:1:t${page}-${i}` })),
        NextToken: page < 11 ? `p${page}` : undefined,
      });
    }
    snsMock.responses.splice(11, 1, { Topics: [{ TopicArn: 'arn:aws:sns:us-east-1:1:Billing-Events' }] });
    const result = await topic.options({ auth }, dropdownContext({ searchValue: 'billing' }));
    expect(result.options).toEqual([{ label: 'Billing-Events', value: 'arn:aws:sns:us-east-1:1:Billing-Events' }]);
    expect(result.placeholder).toBeUndefined();
    expect(sentAt({ index: 0 })).toBeInstanceOf(ListTopicsCommand);
  });

  it('keeps the truncated placeholder without a search', async () => {
    for (let page = 0; page < 11; page++) {
      snsMock.responses.push({
        Topics: Array.from({ length: 100 }, (_, i) => ({ TopicArn: `arn:aws:sns:us-east-1:1:t${page}-${i}` })),
        NextToken: 'more',
      });
    }
    const result = await topic.options({ auth }, dropdownContext({}));
    expect(result.options).toHaveLength(1000);
    expect(result.placeholder).toContain('Showing the first 1000 topics');
  });

  it('labels subscriptions with the topic account id and filters them', async () => {
    snsMock.responses.push({
      Subscriptions: [
        { SubscriptionArn: 'arn:aws:sns:us-east-1:111111111111:orders:a', TopicArn: 'arn:aws:sns:us-east-1:111111111111:orders', Protocol: 'sqs', Endpoint: 'q' },
        { SubscriptionArn: 'arn:aws:sns:us-east-1:222222222222:orders:b', TopicArn: 'arn:aws:sns:us-east-1:222222222222:orders', Protocol: 'sqs', Endpoint: 'q' },
        { SubscriptionArn: 'arn:aws:sns:us-east-1:222222222222:billing:c', TopicArn: 'arn:aws:sns:us-east-1:222222222222:billing', Protocol: 'email', Endpoint: 'a@b.c' },
      ],
    });
    const result = await subscription.options({ auth }, dropdownContext({ searchValue: 'ORDERS' }));
    expect(result.options).toEqual([
      { label: 'orders (111111111111) → sqs: q', value: 'arn:aws:sns:us-east-1:111111111111:orders:a' },
      { label: 'orders (222222222222) → sqs: q', value: 'arn:aws:sns:us-east-1:222222222222:orders:b' },
    ]);
    expect(sentAt({ index: 0 })).toBeInstanceOf(ListSubscriptionsCommand);
  });

  it('says when no topic matches the search', async () => {
    snsMock.responses.push({ Topics: [{ TopicArn: TOPIC }] });
    const result = await topic.options({ auth }, dropdownContext({ searchValue: 'nope' }));
    expect(result.options).toEqual([]);
    expect(result.placeholder).toBe('No topics match "nope"');
  });
});

describe('parseYesNo', () => {
  it.each([true, 'true', 'yes', ' YES ', 'True'])('reads %s as yes', (value) => {
    expect(parseYesNo({ value, field: 'F' })).toBe(true);
  });

  it.each([false, 'false', 'no', ' No ', '', null, undefined])('reads %s as no', (value) => {
    expect(parseYesNo({ value, field: 'F' })).toBe(false);
  });

  it.each(['maybe', 1, {}])('rejects %s naming the field', (value) => {
    expect(() => parseYesNo({ value, field: 'Raw Message Delivery' })).toThrow('Raw Message Delivery must be Yes or No');
  });
});

describe('collectPages bounds', () => {
  it('stops when an empty page repeats the same token', async () => {
    let calls = 0;
    await expect(
      collectPages({
        operation: 'list topics',
        noun: 'topics',
        cap: 1000,
        onCap: 'throw',
        fetchPage: async () => {
          calls++;
          return { items: [], nextToken: 'same' };
        },
      })
    ).rejects.toThrow('empty page with the same page token');
    expect(calls).toBe(2);
  });

  it('stops after the page-count bound', async () => {
    let calls = 0;
    await expect(
      collectPages({
        operation: 'list topics',
        noun: 'topics',
        cap: 5,
        onCap: 'truncate',
        fetchPage: async () => {
          calls++;
          return { items: [], nextToken: `t${calls}` };
        },
      })
    ).rejects.toThrow('stopped after 55 pages');
    expect(calls).toBe(55);
  });

  it('uses the generic advice when none is given', async () => {
    await expect(
      collectPages({
        operation: 'list things',
        noun: 'things',
        cap: 1,
        onCap: 'throw',
        fetchPage: async () => ({ items: [1], nextToken: 'more' }),
      })
    ).rejects.toThrow('This action returns at most 1; clean up unused things.');
  });
});

describe('mapSnsError', () => {
  it('says only writes may have been applied on timeout', () => {
    const timeout = awsError({ name: 'TimeoutError', message: 't' });
    expect(mapSnsError({ operation: 'publish', write: true, error: timeout }).message).toContain(
      'A write may still have been applied.'
    );
    const read = mapSnsError({ operation: 'list topics', write: false, error: timeout }).message;
    expect(read).toBe('Amazon SNS list topics failed: the request timed out (t). Try again.');
  });

  it.each(['constructor', 'toString', 'hasOwnProperty'])('gives no hint for the prototype key %s', (name) => {
    expect(mapSnsError({ operation: 'list topics', write: false, error: awsError({ name, message: 'weird' }) }).message).toBe(
      `Amazon SNS list topics failed: ${name}: weird`
    );
    const withCode = Object.assign(awsError({ name: 'Error', message: 'weird' }), { Code: name });
    expect(mapSnsError({ operation: 'list topics', write: false, error: withCode }).message).toBe(
      'Amazon SNS list topics failed: Error: weird'
    );
  });
});

describe('message attributes reserved keys', () => {
  it('rejects the key __proto__', () => {
    expect(() => buildMessageAttributes({ attributes: '{"__proto__": "x", "ok": "y"}' })).toThrow(
      'Message attribute name "__proto__" is not allowed. Rename it; __proto__ cannot be used as an attribute name.'
    );
  });

  it.each(['constructor', 'prototype'])('passes the key %s through', (key) => {
    const result = buildMessageAttributes({ attributes: `{"${key}": "x", "ok": 2}` });
    expect(result).toEqual({
      [key]: { DataType: 'String', StringValue: 'x' },
      ok: { DataType: 'Number', StringValue: '2' },
    });
    expect(Object.hasOwn(result ?? {}, key)).toBe(true);
  });

  it('publishes an attribute named constructor', async () => {
    snsMock.responses.push({ MessageId: 'm' });
    await sendMessageAction.run(
      runContext({ propsValue: { topic: TOPIC, message: 'hi', message_attributes: { constructor: 'x', prototype: 'y' } } })
    );
    expect(sentAt({ index: 0 })).toMatchObject({
      input: {
        MessageAttributes: {
          constructor: { DataType: 'String', StringValue: 'x' },
          prototype: { DataType: 'String', StringValue: 'y' },
        },
      },
    });
  });

  it('does not publish when a reserved key is present', async () => {
    await expect(
      sendMessageAction.run(runContext({ propsValue: { topic: TOPIC, message: 'hi', message_attributes: '{"__proto__": "x"}' } }))
    ).rejects.toThrow('not allowed');
    expect(snsMock.sent).toHaveLength(0);
  });

  it('publishes with the exact Publish input', async () => {
    snsMock.responses.push({ MessageId: 'm' });
    await sendMessageAction.run(runContext({ propsValue: { topic: TOPIC, message: 'hi', message_attributes: { a: 'x' } } }));
    expect(sentAt({ index: 0 })).toBeInstanceOf(PublishCommand);
    expect(sentAt({ index: 0 })).toMatchObject({
      input: { TopicArn: TOPIC, Message: 'hi', MessageAttributes: { a: { DataType: 'String', StringValue: 'x' } } },
    });
  });
});

describe('auth description', () => {
  it('names sns:ListTopics as needed by the connection check', () => {
    expect(amazonSnsAuth.description).toContain('The connection check calls sns:ListTopics');
    expect(amazonSnsAuth.description).toContain('needs sns:ListTopics plus');
  });
});

describe('dropdown search scan budget', () => {
  const TOTAL_PAGES = 1100;

  function subscriptionPage({ page }: { page: number }) {
    return {
      Subscriptions: Array.from({ length: 100 }, (_, i) => ({
        SubscriptionArn: `arn:aws:sns:us-east-1:111122223333:alerts:${page}-${i}`,
        TopicArn: 'arn:aws:sns:us-east-1:111122223333:alerts',
        Protocol: 'sms',
        Endpoint: page === 1060 && i === 0 ? 'ops@acme.com' : `+1415555${String(page * 100 + i).padStart(6, '0')}`,
      })),
      NextToken: page + 1 < TOTAL_PAGES ? String(page + 1) : undefined,
    };
  }

  function fetchPageFor({ search, counter }: { search: string; counter: { calls: number } }) {
    return async (nextToken: string | undefined) => {
      counter.calls++;
      const page = nextToken === undefined ? 0 : Number(nextToken);
      const raw = subscriptionPage({ page });
      const items = raw.Subscriptions.filter((s) => matchesSearch({ search, texts: [s.Endpoint, s.SubscriptionArn] })).map(
        (s) => ({ label: s.Endpoint, value: s.SubscriptionArn })
      );
      return { items, nextToken: raw.NextToken, scanned: raw.Subscriptions.length };
    };
  }

  it('stops a search for a subscription on page 1061 of 1100 at the 20-page budget without throwing', async () => {
    const counter = { calls: 0 };
    const result = await collectPages({
      operation: 'list subscriptions',
      noun: 'subscriptions',
      cap: 1000,
      onCap: 'truncate',
      scanBudget: SNS_SEARCH_SCAN_BUDGET,
      fetchPage: fetchPageFor({ search: 'ops@acme.com', counter }),
    });
    expect(SNS_SEARCH_SCAN_BUDGET).toEqual({ maxPages: 20, maxMs: 25000 });
    expect(counter.calls).toBe(20);
    expect(result).toEqual({ items: [], truncated: false, scanStopped: true, scanned: 2000 });
  });

  it('stops a search when the time budget runs out', async () => {
    const counter = { calls: 0 };
    let clock = 0;
    const result = await collectPages({
      operation: 'list subscriptions',
      noun: 'subscriptions',
      cap: 1000,
      onCap: 'truncate',
      scanBudget: { maxPages: 100, maxMs: 25000, now: () => clock },
      fetchPage: async (nextToken) => {
        clock += 10000;
        return fetchPageFor({ search: 'nothing', counter })(nextToken);
      },
    });
    expect(counter.calls).toBe(3);
    expect(result.scanStopped).toBe(true);
    expect(result.scanned).toBe(300);
  });

  it('keeps the 10-page cap without a search (control)', async () => {
    const counter = { calls: 0 };
    const result = await collectPages({
      operation: 'list subscriptions',
      noun: 'subscriptions',
      cap: 1000,
      onCap: 'truncate',
      fetchPage: fetchPageFor({ search: '', counter }),
    });
    expect(result.truncated).toBe(true);
    expect(counter.calls).toBe(10);
  });

  it('returns exactly 1000 topics when the 10th page has no NextToken, with onCap throw', async () => {
    let n = 0;
    const result = await collectPages({
      operation: 'list topics',
      noun: 'topics',
      cap: 1000,
      onCap: 'throw',
      fetchPage: async () => {
        n++;
        return { items: Array.from({ length: 100 }, (_, i) => `t${n}-${i}`), nextToken: n < 10 ? String(n) : undefined };
      },
    });
    expect(result.items).toHaveLength(1000);
  });

  it('shows the searched placeholder in the subscription dropdown instead of an error', async () => {
    for (let page = 0; page < 21; page++) {
      snsMock.responses.push(subscriptionPage({ page }));
    }
    const subscription = subscriptionDropdown({ description: 'd' });
    const result = await subscription.options({ auth }, dropdownContext({ searchValue: 'ops@acme.com' }));
    expect(result).toEqual({
      disabled: false,
      options: [],
      placeholder:
        'Searched the first 2000 subscriptions; type more of the name to narrow the search, or enter an ARN in custom mode',
    });
    expect(snsMock.sent).toHaveLength(20);
  });

  it('shows the searched placeholder in the topic dropdown instead of an error', async () => {
    for (let page = 0; page < 21; page++) {
      snsMock.responses.push({
        Topics: Array.from({ length: 100 }, (_, i) => ({ TopicArn: `arn:aws:sns:us-east-1:1:t${page}-${i}` })),
        NextToken: `p${page}`,
      });
    }
    const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
    const result = await topic.options({ auth }, dropdownContext({ searchValue: 'billing' }));
    expect(result).toEqual({
      disabled: false,
      options: [],
      placeholder: 'Searched the first 2000 topics; type more of the name to narrow the search, or enter an ARN in custom mode',
    });
    expect(snsMock.sent).toHaveLength(20);
  });
});

describe('assertConfirmedArn', () => {
  it('does not report a subscription id pasted without the arn prefix as pending', () => {
    expect(() => assertConfirmedArn({ arn: '80289ba6-0fd4-4079-afb4-ce8c8260f0ca' })).toThrow(
      'Subscription ARN must look like arn:aws:sns:<region>:<account>:<topic>:<id>.'
    );
  });

  it.each(['PendingConfirmation', 'pending confirmation', 'PENDINGCONFIRMATION'])('reports %s as pending', (arn) => {
    expect(() => assertConfirmedArn({ arn })).toThrow('still pending confirmation');
  });

  it('accepts a subscription ARN', () => {
    expect(() => assertConfirmedArn({ arn: SUB })).not.toThrow();
  });

  it('rejects a non-ARN in the unsubscribe run before calling AWS', async () => {
    await expect(unsubscribeAction.run(runContext({ propsValue: { subscription_arn: 'not-an-arn' } }))).rejects.toThrow(
      'Subscription ARN must look like'
    );
    expect(snsMock.sent).toHaveLength(0);
  });
});

describe('send message subject', () => {
  it('accepts 99 characters', () => {
    expect(() => validateSubject({ subject: 'a'.repeat(99) })).not.toThrow();
  });

  it('rejects 100 characters before publishing', async () => {
    await expect(
      sendMessageAction.run(runContext({ propsValue: { topic: TOPIC, message: 'hi', subject: 'a'.repeat(100) } }))
    ).rejects.toThrow('Subject must be less than 100 characters (at most 99), but it has 100.');
    expect(snsMock.sent).toHaveLength(0);
  });

  it.each(['a\nb', 'a\rb', 'a\r\nb'])('rejects line breaks in %j', (subject) => {
    expect(() => validateSubject({ subject })).toThrow('Subject must be a single line');
  });

  it.each(['a\tb', 'a\u0007b', 'a\u007fb'])('rejects control characters in %j', (subject) => {
    expect(() => validateSubject({ subject })).toThrow('Subject must not contain control characters');
  });

  it('states the limit in the help text', () => {
    expect(sendMessageAction.props.subject.description).toContain('less than 100 characters');
  });
});

describe('send sms length', () => {
  it('accepts 1600 characters', () => {
    expect(validateSmsMessage({ message: 'a'.repeat(1600) })).toHaveLength(1600);
  });

  it('rejects 1601 characters before sending', async () => {
    await expect(
      sendSmsAction.run(
        runContext({ propsValue: { phone_number: '+14155550123', message: 'a'.repeat(1601), sms_type: 'Transactional' } })
      )
    ).rejects.toThrow('Message is 1601 characters; Amazon SNS accepts at most 1600 characters per SMS publish.');
    expect(snsMock.sent).toHaveLength(0);
  });

  it('states the limit in the help text', () => {
    expect(sendSmsAction.props.message.description).toContain('1,600 characters');
  });
});

describe('send message help text', () => {
  it('says message attributes do not filter when the scope is MessageBody', () => {
    expect(sendMessageAction.props.message_attributes.description).toContain('MessageBody');
  });

  it('says the topic must be in the connection region', () => {
    expect(sendMessageAction.props.topic.description).toContain("connection's AWS region");
    expect(
      mapSnsError({ operation: 'publish', write: true, error: awsError({ name: 'NotFound', message: 'x' }) }).message
    ).toContain('in the connection region');
  });
});

describe('round-2 review fixes', () => {
  function topicPage({ page, next }: { page: number; next: boolean }) {
    return {
      Topics: Array.from({ length: 100 }, (_, i) => ({ TopicArn: `arn:aws:sns:us-east-1:1:t${page}-${i}` })),
      NextToken: next ? `p${page}` : undefined,
    };
  }

  it.each([
    awsError({ name: 'ThrottledException', message: 'Rate exceeded' }),
    awsError({ name: 'Throttling', message: 'Rate exceeded' }),
    Object.assign(new Error('Rate exceeded'), { Code: 'Throttling' }),
  ])('keeps the topic dropdown enabled when SNS throttles a search (%s)', async (error) => {
    snsMock.responses.push(topicPage({ page: 0, next: true }), error, error, error);
    const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
    const result = await topic.options({ auth }, dropdownContext({ searchValue: 'billing' }));
    expect(result).toEqual({
      disabled: false,
      options: [],
      placeholder: 'Amazon SNS is limiting requests. Pause typing, then search again.',
    });
  });

  it('keeps the subscription dropdown enabled when SNS throttles', async () => {
    snsMock.responses.push(awsError({ name: 'ThrottledException', message: 'Rate exceeded' }));
    const subscription = subscriptionDropdown({ description: 'd' });
    const result = await subscription.options({ auth }, dropdownContext({ searchValue: 'ops' }));
    expect(result).toEqual({
      disabled: false,
      options: [],
      placeholder: 'Amazon SNS is limiting requests. Pause typing, then search again.',
    });
  });

  it('still disables the dropdown for other errors without a search', async () => {
    snsMock.responses.push(awsError({ name: 'InvalidClientTokenId', message: 'bad key' }));
    const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
    const result = await topic.options({ auth }, dropdownContext({}));
    expect(result.disabled).toBe(true);
    expect(result.placeholder).toContain('Amazon SNS list topics failed');
  });

  it('stops the unsearched subscription dropdown after 10 pages of mostly pending subscriptions', async () => {
    for (let page = 0; page < 30; page++) {
      snsMock.responses.push({
        Subscriptions: Array.from({ length: 100 }, (_, i) => ({
          SubscriptionArn: i === 0 ? `arn:aws:sns:us-east-1:1:t:${page}` : 'PendingConfirmation',
          TopicArn: 'arn:aws:sns:us-east-1:1:t',
          Protocol: 'email',
          Endpoint: `u${page}-${i}@acme.com`,
        })),
        NextToken: `p${page}`,
      });
    }
    const subscription = subscriptionDropdown({ description: 'd' });
    const result = await subscription.options({ auth }, dropdownContext({}));
    expect(snsMock.sent).toHaveLength(10);
    expect(result.disabled).toBe(false);
    expect(result.options).toHaveLength(10);
    expect(result.placeholder).toBe('Showing the first 1000 subscriptions; enter an ARN in custom mode for others');
  });

  it('tells a search with more than 1000 matches to narrow the search', async () => {
    for (let page = 0; page < 12; page++) {
      snsMock.responses.push(topicPage({ page, next: page < 11 }));
    }
    const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
    const result = await topic.options({ auth }, dropdownContext({ searchValue: 't' }));
    expect(result.options).toHaveLength(1000);
    expect(result.disabled).toBe(false);
    expect(result.placeholder).toBe('Showing the first 1000 matches; type more of the name to narrow the list');
  });

  it('returns the narrow-the-search note as the only message for a scan-stopped search with no matches', async () => {
    for (let page = 0; page < 21; page++) {
      snsMock.responses.push(topicPage({ page, next: true }));
    }
    const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
    const result = await topic.options({ auth }, dropdownContext({ searchValue: 'billing' }));
    expect(result.disabled).toBe(false);
    expect(result.options).toEqual([]);
    expect(result.placeholder).toContain('type more of the name to narrow the search');
  });

  it('reports a missing PendingConfirmation attribute on subscribe', async () => {
    snsMock.responses.push({ SubscriptionArn: SUB }, { Attributes: {} });
    const output = await subscribeAction.run(
      runContext({ propsValue: { topic_arn: TOPIC, protocol: 'email', endpoint: 'a@b.c' } })
    );
    expect(output).toMatchObject({
      pending_confirmation: null,
      pending_confirmation_error: 'Amazon SNS did not return the PendingConfirmation attribute.',
    });
    const field = (subscribeAction.outputSchema?.fields ?? []).find((f) => f.key === 'pending_confirmation_error');
    expect(field?.description).toContain('did not return the PendingConfirmation attribute');
  });

  it.each([
    ['localhost:4566', 'http://localhost:4566'],
    ['LOCALHOST', 'http://LOCALHOST'],
    ['127.0.0.1:5000/', 'http://127.0.0.1:5000/'],
    ['127.10.20.30', 'http://127.10.20.30'],
    ['0.0.0.0:4566', 'http://0.0.0.0:4566'],
    ['[::1]:4566', 'http://[::1]:4566'],
    ['::1', 'http://[::1]'],
    ['sns.us-east-1.amazonaws.com', 'https://sns.us-east-1.amazonaws.com'],
    ['localhost.example.com', 'https://localhost.example.com'],
    ['127.example.com', 'https://127.example.com'],
    ['https://localhost:4566', 'https://localhost:4566'],
  ])('adds the right scheme to %s', (value, expected) => {
    expect(normalizeEndpoint({ value })).toBe(expected);
  });

  it('counts subject characters, not UTF-16 units', () => {
    expect(() => validateSubject({ subject: '\u{1F600}'.repeat(99) })).not.toThrow();
    expect(() => validateSubject({ subject: '\u{1F600}'.repeat(100) })).toThrow('but it has 100.');
  });

  it('counts SMS characters, not UTF-16 units', () => {
    const message = '\u{1F600}'.repeat(1600);
    expect(validateSmsMessage({ message })).toBe(message);
    expect(() => validateSmsMessage({ message: '\u{1F600}'.repeat(1601) })).toThrow('Message is 1601 characters');
  });
});

describe('round-3 review fixes', () => {
  const EMPTY_TOPIC =
    'Topic ARN is empty. Pick a topic or map a topic ARN (Create Topic and List Subscriptions return null when there is none).';

  it('trims a real topic ARN', () => {
    expect(requireTopicArn({ value: ` ${TOPIC} ` })).toBe(TOPIC);
  });

  it.each([null, undefined, '', '   '])('rejects the topic value %s', (value) => {
    expect(() => requireTopicArn({ value })).toThrow(EMPTY_TOPIC);
  });

  const topicActions = [
    { name: 'send message', run: (topic: unknown) => sendMessageAction.run(runContext({ propsValue: { topic, message: 'hi' } })) },
    { name: 'delete topic', run: (topic: unknown) => deleteTopicAction.run(runContext({ propsValue: { topic_arn: topic } })) },
    { name: 'get topic', run: (topic: unknown) => getTopicAction.run(runContext({ propsValue: { topic_arn: topic } })) },
    {
      name: 'subscribe',
      run: (topic: unknown) =>
        subscribeAction.run(runContext({ propsValue: { topic_arn: topic, protocol: 'email', endpoint: 'a@b.c' } })),
    },
  ];

  it.each(topicActions.flatMap((action) => [null, ''].map((value) => ({ ...action, value }))))(
    '$name names the empty Topic field for $value',
    async ({ run, value }) => {
      await expect(run(value)).rejects.toThrow(EMPTY_TOPIC);
      expect(snsMock.sent).toHaveLength(0);
    }
  );

  it.each([
    { name: 'send message', run: () => sendMessageAction.run(runContext({ propsValue: { topic: TOPIC, message: 'hi' } })), what: 'message' },
    {
      name: 'send sms',
      run: () => sendSmsAction.run(runContext({ propsValue: { phone_number: '+14155550123', message: 'hi', sms_type: 'Transactional' } })),
      what: 'SMS',
    },
  ])('$name says a timed-out publish may already have been sent', async ({ run, what }) => {
    snsMock.responses.push(awsError({ name: 'TimeoutError', message: 'slow' }));
    await expect(run()).rejects.toThrow(
      `the request timed out (slow). The ${what} may already have been sent; check before sending again.`
    );
    expect(snsMock.sent).toHaveLength(1);
  });

  it('keeps the topic dropdown typeable when a search fails', async () => {
    snsMock.responses.push(awsError({ name: 'TimeoutError', message: 'slow' }));
    const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
    const result = await topic.options({ auth }, dropdownContext({ searchValue: 'billing' }));
    expect(result).toEqual({
      disabled: false,
      options: [],
      placeholder: 'Amazon SNS list topics failed: the request timed out (slow). Try again.',
    });
  });

  it('keeps the subscription dropdown typeable when a search fails', async () => {
    snsMock.responses.push(awsError({ name: 'InvalidClientTokenId', message: 'bad key' }));
    const subscription = subscriptionDropdown({ description: 'd' });
    const result = await subscription.options({ auth }, dropdownContext({ searchValue: 'ops' }));
    expect(result.disabled).toBe(false);
    expect(result.options).toEqual([]);
    expect(result.placeholder).toContain('Amazon SNS list subscriptions failed');
  });

  it.each([undefined, '', '  '])('disables the dropdown on an error without a search (%s)', async (searchValue) => {
    snsMock.responses.push(awsError({ name: 'TimeoutError', message: 'slow' }));
    const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
    const result = await topic.options({ auth }, dropdownContext({ searchValue }));
    expect(result.disabled).toBe(true);
    expect(result.placeholder).toBe('Amazon SNS list topics failed: the request timed out (slow). Try again.');
  });
});
