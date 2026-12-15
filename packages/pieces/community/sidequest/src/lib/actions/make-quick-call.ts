import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sideQuestAuth } from '../..';
import { sideQuestCommon } from '../common';

export const makeQuickCall = createAction({
  auth: sideQuestAuth,
  name: 'make_quick_call',
  displayName: 'Call a Business ($1)',
  description:
    'A real person calls, asks your questions, and writes down the answers. $1 a call, paid from your SideQuest balance.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Posts a paid quest for a real person to call one phone number and find out an answer (for example store hours, stock, a price, or the right contact). Costs $1.00 from the SideQuest balance. Each run posts and pays for a new call; retrying the same step in the same run never posts twice.',
    idempotent: false,
  },
  props: {
    phone_number: Property.ShortText({
      displayName: 'Phone Number',
      description: 'The number to call, with country code.',
      placeholder: '+12155550100',
      required: true,
    }),
    business_name: Property.ShortText({
      displayName: 'Who You Are Calling',
      description: 'The business or person, so the caller asks for the right one.',
      placeholder: 'Joe’s Hardware, Newtown PA',
      required: true,
    }),
    question: Property.LongText({
      displayName: 'What to Find Out',
      description: 'Plain words, one question per line works best.',
      placeholder: 'Do you have the DeWalt 20V drill in stock?\nWhat is the price?',
      required: true,
    }),
    on_behalf_of: Property.ShortText({
      displayName: 'Calling on Behalf Of',
      description: 'Optional. The name the caller gives if asked who they are calling for.',
      required: false,
    }),
    if_no_answer: Property.StaticDropdown({
      displayName: 'If Nobody Answers',
      required: true,
      defaultValue: 'retry_then_voicemail',
      options: {
        options: [
          { label: 'Call up to 3 times, then leave a voicemail', value: 'retry_then_voicemail' },
          { label: 'Leave a voicemail', value: 'voicemail' },
        ],
      },
    }),
    callback_number: Property.ShortText({
      displayName: 'Callback Number',
      description: 'Optional. Left in the voicemail so they can call you back.',
      required: false,
    }),
    record: Property.Checkbox({
      displayName: 'Record the Call',
      description: 'The caller announces the recording if someone answers.',
      required: false,
      defaultValue: true,
    }),
    confirm_accurate: Property.Checkbox({
      displayName: 'The Number and Questions Are Correct',
      description:
        'Required. Wrong details can get your account blocked from posting.',
      required: true,
      defaultValue: false,
    }),
  },
  async run(context) {
    const p = context.propsValue;
    if (!p.confirm_accurate) {
      throw new Error('Check "The Number and Questions Are Correct" before placing the call.');
    }
    const idempotencyKey = buildIdempotencyKey({
      runId: context.run.id,
      stepName: context.step.name,
      content: [p.phone_number, p.business_name, p.question, p.on_behalf_of ?? ''].join('|'),
    });
    const who = p.on_behalf_of ? ` If asked, you are calling on behalf of ${p.on_behalf_of}.` : '';
    return sideQuestCommon.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/quests',
      body: {
        template: 'phone_call',
        proof_template: 'phone_call',
        title: `Call ${p.business_name}`.slice(0, 140),
        reward_usd: 0.8,
        funding: 'balance',
        confirm_accurate: true,
        idempotency_key: idempotencyKey,
        brief: {
          what: `Call ${p.business_name} and find out:\n${p.question}${who}`,
          how: 'Write every answer in your notes, plus who you spoke to.',
          which: p.business_name,
        },
        details: {
          call: {
            number: p.phone_number,
            if_no_answer: p.if_no_answer,
            record: !!p.record,
            ...(p.callback_number ? { callback_number: p.callback_number } : {}),
          },
        },
      },
    });
  },
});

function buildIdempotencyKey({ runId, stepName, content }: { runId: string; stepName: string; content: string }): string {
  const hash = Array.from(content).reduce(
    (h, ch) => Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0,
    0x811c9dc5,
  );
  return `ap-${runId}-${stepName}-${hash.toString(36)}`.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 128);
}
