import { DropdownState, Property, tryCatch } from '@activepieces/pieces-framework';
import type { Client } from '@microsoft/microsoft-graph-client';

import { microsoftOneNoteAuth } from '../auth';
import { microsoftOneNoteClient } from './client';

import type { MicrosoftOneNoteList, Notebook, OnenotePage, OnenoteSection } from './types';

function notebookId<R extends boolean>({
  required,
  displayName = 'Notebook',
  description = 'The notebook to use.',
}: PropParams<R>) {
  return Property.Dropdown({
    auth: microsoftOneNoteAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect your account first' });
      }
      const client = microsoftOneNoteClient.create({ auth });
      const { data: notebooks, error } = await tryCatch<Notebook[]>(() =>
        listAll<Notebook>({ client, path: '/me/onenote/notebooks', select: 'id,displayName' }),
      );
      if (error) {
        return disabledOptions({ placeholder: 'Failed to load notebooks' });
      }
      if (notebooks.length === 0) {
        return { disabled: false, options: [], placeholder: 'No notebooks found' };
      }
      return {
        disabled: false,
        options: notebooks.map((notebook) => ({
          label: notebook.displayName || 'Untitled notebook',
          value: notebook.id ?? '',
        })),
      };
    },
  });
}

function sectionId<R extends boolean>({
  required,
  displayName = 'Section',
  description = 'The section to use.',
}: PropParams<R>) {
  return Property.Dropdown({
    auth: microsoftOneNoteAuth,
    displayName,
    description,
    required,
    refreshers: ['notebook_id'],
    options: async ({ auth, notebook_id }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect your account first' });
      }
      if (!notebook_id) {
        return disabledOptions({ placeholder: 'Select a notebook first' });
      }
      const client = microsoftOneNoteClient.create({ auth });
      const { data: sections, error } = await tryCatch<OnenoteSection[]>(() =>
        listAll<OnenoteSection>({
          client,
          path: `/me/onenote/notebooks/${String(notebook_id)}/sections`,
          select: 'id,displayName',
        }),
      );
      if (error) {
        return disabledOptions({ placeholder: 'Failed to load sections' });
      }
      if (sections.length === 0) {
        return { disabled: false, options: [], placeholder: 'No sections found' };
      }
      return {
        disabled: false,
        options: sections.map((section) => ({
          label: section.displayName || 'Untitled section',
          value: section.id ?? '',
        })),
      };
    },
  });
}

function pageId<R extends boolean>({
  required,
  displayName = 'Page',
  description = 'The page to use.',
}: PropParams<R>) {
  return Property.Dropdown({
    auth: microsoftOneNoteAuth,
    displayName,
    description,
    required,
    refreshers: ['section_id'],
    options: async ({ auth, section_id }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect your account first' });
      }
      if (!section_id) {
        return disabledOptions({ placeholder: 'Select a section first' });
      }
      const client = microsoftOneNoteClient.create({ auth });
      const { data: pages, error } = await tryCatch<OnenotePage[]>(() =>
        listAll<OnenotePage>({
          client,
          path: `/me/onenote/sections/${String(section_id)}/pages`,
          select: 'id,title',
        }),
      );
      if (error) {
        return disabledOptions({ placeholder: 'Failed to load pages' });
      }
      if (pages.length === 0) {
        return { disabled: false, options: [], placeholder: 'No pages found' };
      }
      return {
        disabled: false,
        options: pages.map((page) => ({
          label: page.title || 'Untitled page',
          value: page.id ?? '',
        })),
      };
    },
  });
}

function disabledOptions({ placeholder }: { placeholder: string }): DropdownState<never> {
  return { disabled: true, options: [], placeholder };
}

async function listAll<T>({
  client,
  path,
  select,
}: {
  client: Client;
  path: string;
  select: string;
}): Promise<T[]> {
  const firstPage: MicrosoftOneNoteList<T> = await client.api(path).select(select).top(100).get();
  return collectRemainingPages<T>({
    client,
    items: firstPage.value,
    nextLink: firstPage['@odata.nextLink'],
    requestsMade: 1,
  });
}

async function collectRemainingPages<T>({
  client,
  items,
  nextLink,
  requestsMade,
}: {
  client: Client;
  items: T[];
  nextLink: string | undefined;
  requestsMade: number;
}): Promise<T[]> {
  if (!nextLink || requestsMade >= MAX_PAGES) {
    return items;
  }
  const nextPage: MicrosoftOneNoteList<T> = await client.api(nextLink).get();
  return collectRemainingPages<T>({
    client,
    items: [...items, ...nextPage.value],
    nextLink: nextPage['@odata.nextLink'],
    requestsMade: requestsMade + 1,
  });
}

export const microsoftOneNoteProps = { notebookId, sectionId, pageId };

const MAX_PAGES = 10;

export type PropParams<R extends boolean> = {
  required: R;
  displayName?: string;
  description?: string;
};
