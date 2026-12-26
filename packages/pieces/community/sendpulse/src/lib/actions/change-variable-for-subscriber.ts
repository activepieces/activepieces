import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { sendpulseApiCall } from '../common/client';
import { mailingListDropdown } from '../common/props';

type SendpulseVariable = {
  name: string;
  type: string;
};

const variableDropdown = Property.Dropdown({
  auth: sendpulseAuth,
  displayName: 'Variable Name',
  description: 'Lists the variables of the selected mailing list.',
  required: true,
  refreshers: ['mailingListId'],
  options: async ({ auth, mailingListId }) => {
    if (!auth || !mailingListId) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Please select a mailing list first',
      };
    }

    try {
      const variables = await sendpulseApiCall<SendpulseVariable[]>({
        auth: auth.props,
        method: HttpMethod.GET,
        resourceUri: `/addressbooks/${mailingListId}/variables`,
      });

      if (!variables.length) {
        return {
          disabled: true,
          options: [],
          placeholder: 'No variables found in this mailing list',
        };
      }

      return {
        disabled: false,
        options: variables
          .filter(variable => variable.name !== 'email')
          .map((variable) => ({
            label: `${variable.name} (${variable.type})`,
            value: variable.name,
          })),
      };
    } catch (error: unknown) {
      return {
        disabled: true,
        options: [],
        placeholder: `Failed to load variables: ${messageOf(error)}`,
      };
    }
  },
});

export const changeVariableForSubscriberAction = createAction({
  auth: sendpulseAuth,
  name: 'change-variable-for-subscriber',
  classification: 'WRITE',
  displayName: 'Change Variable for Subscriber',
  description: 'Set one variable for a subscriber in a mailing list.',
  audience: 'both',
  aiMetadata: { description: 'Sets a single named variable (custom field) to a given value for one subscriber, identified by email, within a specific SendPulse mailing list. Use to overwrite a single field value; the variable must already exist on the list and its type (number/date) is validated against the value. Idempotent — repeating with the same value leaves the field unchanged.', idempotent: true },
  props: {
    mailingListId: mailingListDropdown,
    email: Property.ShortText({
      displayName: 'Email Address',
      description: "The subscriber's email address.",
      placeholder: 'subscriber@example.com',
      required: true,
    }),
    variableName: variableDropdown,
    variableValue: Property.ShortText({
      displayName: 'Variable Value',
      description: 'Use YYYY-MM-DD for date variables and digits for numbers.',
      required: true,
    }),
  },
  propertyGroups: [
    { key: 'subscriber', display: 'section', label: 'Subscriber', icon: 'user', props: ['mailingListId', 'email'] },
    { key: 'variable', display: 'section', label: 'Variable', icon: 'sliders', props: ['variableName', 'variableValue'] },
  ],

  async run(context) {
    const { mailingListId, email, variableName, variableValue } = context.propsValue;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new Error(`Invalid email format: ${email}`);
    }

    const variables = await sendpulseApiCall<SendpulseVariable[]>({
      auth: context.auth.props,
      method: HttpMethod.GET,
      resourceUri: `/addressbooks/${mailingListId}/variables`,
    }).catch(emptyVariables);

    const variableType = variables.find((v) => v.name === variableName)?.type ?? null;

    if (variableType) {
      if (variableType === 'number' && isNaN(Number(variableValue))) {
        throw new Error(`Variable "${variableName}" expects a number, but got: ${variableValue}`);
      }
      
      if (variableType === 'date') {
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(variableValue) && !Date.parse(variableValue)) {
          throw new Error(`Variable "${variableName}" expects a date format (YYYY-MM-DD), but got: ${variableValue}`);
        }
      }
    }

    const body = {
      email,
      variables: [
        {
          name: variableName,
          value: variableValue,
        },
      ],
    };

    try {
      const result = await sendpulseApiCall<{ result: boolean }>({
        method: HttpMethod.POST,
        auth: context.auth.props,
        resourceUri: `/addressbooks/${mailingListId}/emails/variable`,
        body,
      });

      if (result.result) {
        return {
          success: true,
          message: `Variable "${variableName}" updated for ${email}`,
          email,
          variableName,
          variableValue,
          variableType,
        };
      } else {
        throw new Error('SendPulse API returned failure');
      }
    } catch (error: unknown) {
      throw new Error(`Failed to update variable: ${messageOf(error)}`);
    }
  },
});

function emptyVariables(): SendpulseVariable[] {
  return [];
}

function messageOf(error: unknown): string {
  return (error instanceof Error && error.message) || 'Unknown error';
}
