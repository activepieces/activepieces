import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, OutputSchema, Property } from '@activepieces/pieces-framework';
import { CHECK_BEFORE_RETRY_ADVICE, isAuthenticationFailure, isRateLimitError, isRecord, normalizeEmail, parseMailingListId, sendpulseApiCall, SendPulseAuthProps, sendpulseErrorStatus } from '../common/client';
import { sendpulseAuth } from '../common/auth';
import { mailingListDropdown } from '../common/props';

function stringifyValue(value: unknown): string {
  return typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : JSON.stringify(value);
}

function mayHaveApplied(error: unknown): boolean {
  if (isAuthenticationFailure(error) || isRateLimitError(error)) {
    return false;
  }
  const status = sendpulseErrorStatus(error);
  return status === null || status === 0 || status === 408 || status >= 500;
}

async function runStep({ call, label }: { call: () => Promise<unknown>; label: string }): Promise<StepFailure | null> {
  try {
    const result = await call();
    if (isRecord(result) && result['result'] === true) {
      return null;
    }
    const refused = isRecord(result) && result['result'] === false;
    return { label, message: `unexpected response ${JSON.stringify(result)}`, outcomeUnknown: !refused };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { label, message: message.replace(CHECK_BEFORE_RETRY_ADVICE, '').trim().replace(/\.+$/, ''), outcomeUnknown: mayHaveApplied(error) };
  }
}

function describeOutcome({ applied, failures }: { applied: string[]; failures: StepFailure[] }): string {
  const unknown = failures.filter((failure) => failure.outcomeUnknown).map((failure) => failure.label);
  const sentences = [
    ...(applied.length > 0 ? [`Already applied: ${applied.join(', ')}.`] : []),
    ...(unknown.length > 0 ? [`It is unknown if this was applied: ${unknown.join(', ')}. Check the contact in SendPulse before retrying.`] : []),
  ];
  return sentences.length > 0 ? sentences.join(' ') : 'Nothing was applied.';
}

async function updatePhone({ auth, listId, email, phone }: { auth: SendPulseAuthProps; listId: string; email: string; phone: string }): Promise<StepFailure | null> {
  return runStep({
    label: 'phone update',
    call: () => sendpulseApiCall<unknown>({
      method: HttpMethod.PUT,
      auth,
      resourceUri: `/addressbooks/${listId}/phone`,
      operation: 'update subscriber phone',
      body: { email, phone },
    }),
  });
}

async function updateVariables({ auth, listId, email, variables }: { auth: SendPulseAuthProps; listId: string; email: string; variables: { name: string; value: string }[] }): Promise<StepFailure | null> {
  return runStep({
    label: 'variables update',
    call: () => sendpulseApiCall<unknown>({
      method: HttpMethod.POST,
      auth,
      resourceUri: `/addressbooks/${listId}/emails/variable`,
      operation: 'update subscriber variables',
      body: { email, variables },
    }),
  });
}

const outputSchema: OutputSchema = {
  fields: [
    { key: 'success', label: 'Success', format: 'boolean' },
    { key: 'message', label: 'Message' },
    { key: 'email', label: 'Email', format: 'email' },
    { key: 'mailingListId', label: 'Mailing List ID' },
    { key: 'phoneUpdated', label: 'Phone Updated', format: 'boolean' },
    { key: 'variablesUpdated', label: 'Variables Updated' },
    {
      key: 'updates',
      label: 'Updates',
      listItems: [
        { key: 'type', label: 'Type' },
        { key: 'success', label: 'Success', format: 'boolean' },
        { key: 'value', label: 'Phone Number' },
        { key: 'count', label: 'Number of Variables', format: 'number' },
      ],
    },
    { key: 'hasFailures', label: 'Has Failures', format: 'boolean' },
  ],
};

export const updateSubscriberAction = createAction({
  auth: sendpulseAuth,
  name: 'update-subscriber',
  classification: 'WRITE',
  displayName: 'Update Subscriber',
  description: "Update a subscriber's phone or variables in a mailing list.",
  audience: 'both',
  aiMetadata: { description: "Updates an existing subscriber, identified by email, within a specific SendPulse mailing list by setting their phone number and/or one or more variables (custom fields) to new values. Use to overwrite a contact's details; at least one of phone or variables must be supplied. Fails if any requested update fails, and the error names which part was already applied. Idempotent — repeating with the same values leaves the contact unchanged.", idempotent: true },
  props: {
    mailingListId: mailingListDropdown,
    email: Property.ShortText({
      displayName: 'Email Address',
      description: "The subscriber's email address.",
      placeholder: 'subscriber@example.com',
      required: true,
    }),
    changesInfo: Property.MarkDown({
      value: 'Empty fields keep their current value. Fill in Phone Number, Variables or both.',
      variant: MarkdownVariant.INFO,
    }),
    phone: Property.ShortText({
      displayName: 'Phone Number',
      description: 'The new phone number, with country code.',
      placeholder: '+14155550123',
      required: false,
    }),
    variables: Property.Object({
      displayName: 'Variables',
      description: 'Custom field names and new values.',
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'subscriber', display: 'section', label: 'Subscriber', icon: 'user', props: ['mailingListId', 'email'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['changesInfo', 'phone', 'variables'] },
  ],
  outputSchema,
  async run(context) {
    const { mailingListId, variables } = context.propsValue;
    const phone = typeof context.propsValue.phone === 'string' ? context.propsValue.phone.trim() : '';
    const variableUpdates = isRecord(variables)
      ? Object.entries(variables).map(([name, value]) => ({ name, value: stringifyValue(value) }))
      : [];

    if (phone.length === 0 && variableUpdates.length === 0) {
      throw new Error('No updates provided. Please specify phone number or variables to update.');
    }

    const listId = parseMailingListId(mailingListId);
    const email = normalizeEmail(context.propsValue.email);
    const auth = context.auth.props;

    const phoneError = phone.length > 0 ? await updatePhone({ auth, listId, email, phone }) : null;
    const variablesError = variableUpdates.length > 0 ? await updateVariables({ auth, listId, email, variables: variableUpdates }) : null;
    const failures = [phoneError, variablesError].flatMap((item) => (item === null ? [] : [item]));

    if (failures.length > 0) {
      const applied = [
        phone.length > 0 && phoneError === null ? 'phone' : null,
        variableUpdates.length > 0 && variablesError === null ? 'variables' : null,
      ].filter((item): item is string => item !== null);
      const reasons = failures.map((failure) => `${failure.label}: ${failure.message}`).join(' | ');
      throw new Error(`SendPulse update subscriber failed for ${email}. ${reasons}. ${describeOutcome({ applied, failures })}`);
    }

    return {
      success: true,
      message: `Subscriber ${email} updated successfully`,
      email,
      mailingListId,
      phoneUpdated: phone.length > 0,
      variablesUpdated: variableUpdates.map((item) => item.name),
      updates: [
        ...(phone.length > 0 ? [{ type: 'phone', success: true, value: phone }] : []),
        ...(variableUpdates.length > 0 ? [{ type: 'variables', success: true, count: variableUpdates.length }] : []),
      ],
      hasFailures: false,
    };
  },
});

type StepFailure = {
  label: string;
  message: string;
  outcomeUnknown: boolean;
};
