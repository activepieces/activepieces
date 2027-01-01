import { Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from './client';

function account({ displayName, description, required }: PropParams) {
  return Property.Dropdown({
    auth: socialMediaStudioAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Social media studio account first',
        };
      }
      const options = await socialMediaStudioClient.listAccounts({
        apiKey: auth.secret_text,
      });
      return {
        disabled: false,
        options,
        placeholder: options.length
          ? undefined
          : 'Connect a social account in Social media studio first',
      };
    },
  });
}

function accounts({ displayName, description, required }: PropParams) {
  return Property.MultiSelectDropdown({
    auth: socialMediaStudioAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Social media studio account first',
        };
      }
      const options = await socialMediaStudioClient.listAccounts({
        apiKey: auth.secret_text,
      });
      return { disabled: false, options };
    },
  });
}

export const socialMediaStudioProps = { account, accounts };

type PropParams = {
  displayName: string;
  description?: string;
  required: boolean;
};
