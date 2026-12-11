import { Property } from '@activepieces/pieces-framework';
import { postwithAuth } from './auth';
import { listAccounts, listBoards, PinterestBoard } from './client';

export const accountsDropdown = Property.MultiSelectDropdown({
  auth: postwithAuth,
  displayName: 'Accounts',
  description: 'The accounts to post to. Postwith makes a version of the post for each one.',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return { disabled: true, options: [], placeholder: 'Connect your Postwith account first.' };
    }
    try {
      const accounts = (await listAccounts(auth.secret_text)).filter((account) => account.canPost);
      if (accounts.length === 0) {
        return {
          disabled: true,
          options: [],
          placeholder: 'No accounts can post yet. Connect one in Postwith first.',
        };
      }
      return {
        disabled: false,
        options: accounts.map((account) => ({
          label: `${account.network} · ${account.name}`,
          value: account.id,
        })),
      };
    } catch (error) {
      return {
        disabled: true,
        options: [],
        placeholder: error instanceof Error ? error.message : 'Postwith could not list your accounts.',
      };
    }
  },
});

export const pinterestBoardsDropdown = Property.MultiSelectDropdown<PinterestBoard, false, typeof postwithAuth>({
  auth: postwithAuth,
  displayName: 'Pinterest Boards',
  description: 'Required when a Pinterest account is chosen: one board for each Pinterest account.',
  required: false,
  refreshers: ['accountIds'],
  options: async ({ auth, accountIds }) => {
    if (!auth) {
      return { disabled: true, options: [], placeholder: 'Connect your Postwith account first.' };
    }
    const chosen = Array.isArray(accountIds) ? accountIds : [];
    try {
      const pinterest = (await listAccounts(auth.secret_text)).filter(
        (account) => account.network === 'Pinterest' && chosen.includes(account.id)
      );
      if (pinterest.length === 0) {
        return { disabled: true, options: [], placeholder: 'Choose a Pinterest account first.' };
      }
      const options = [];
      for (const account of pinterest) {
        for (const board of await listBoards(auth.secret_text, account.id)) {
          options.push({
            label: pinterest.length > 1 ? `${account.name} · ${board.name}` : board.name,
            value: { accountId: account.id, boardId: board.boardId },
          });
        }
      }
      return { disabled: false, options };
    } catch (error) {
      return {
        disabled: true,
        options: [],
        placeholder: error instanceof Error ? error.message : 'Postwith could not list the boards.',
      };
    }
  },
});

export const postIdProp = Property.ShortText({
  displayName: 'Post ID',
  description: 'The postId that Create Post returns.',
  required: true,
});
