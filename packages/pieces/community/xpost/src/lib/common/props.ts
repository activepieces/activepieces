import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { xpostAuth } from '../auth';
import { xpostClient } from './client';

function accounts({ required }: { required: boolean }) {
  return Property.MultiSelectDropdown({
    auth: xpostAuth,
    displayName: 'Accounts',
    description: 'The social accounts to post to. Connect more in xpost under Accounts.',
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your xpost account first' };
      }
      const response = await xpostClient.request<AccountList>({
        token: auth.secret_text,
        method: HttpMethod.GET,
        path: '/social-accounts',
      });
      if (response.data.length === 0) {
        return {
          disabled: true,
          options: [],
          placeholder: 'No social accounts are connected yet. Connect one at https://xpost.to/app/accounts',
        };
      }
      return {
        disabled: false,
        options: response.data.map((account) => ({
          label: `${PLATFORM_NAMES[account.platform] ?? account.platform} — ${account.username}${account.status === 'active' ? '' : ' (needs reconnecting)'}`,
          value: account.ref ?? account.id,
        })),
      };
    },
  });
}

function post({ description }: { description: string }) {
  return Property.Dropdown({
    auth: xpostAuth,
    displayName: 'Post',
    description,
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your xpost account first' };
      }
      const response = await xpostClient.request<PostList>({
        token: auth.secret_text,
        method: HttpMethod.GET,
        path: '/posts',
        queryParams: { limit: '50' },
      });
      if (response.data.length === 0) {
        return { disabled: true, options: [], placeholder: 'This project has no posts yet' };
      }
      return {
        disabled: false,
        options: response.data.map((item) => ({
          label: `${truncate({ text: item.caption ?? '(no caption)', max: 60 })} · ${item.status}`,
          value: item.id,
        })),
      };
    },
  });
}

function truncate({ text, max }: { text: string; max: number }): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const PLATFORM_NAMES: Record<string, string> = {
  x: 'X',
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  threads: 'Threads',
  bluesky: 'Bluesky',
  pinterest: 'Pinterest',
};

export const xpostProps = { accounts, post };
export const xpostPlatformNames = PLATFORM_NAMES;

type AccountList = {
  data: { id: string; ref?: string; platform: string; username: string; status: string }[];
};

type PostList = {
  data: { id: string; caption: string | null; status: string }[];
};
