import { createAction, Property } from '@activepieces/pieces-framework';
import { biginAuth } from '../auth';
import { BIGIN_RECORD_MODULES } from '../common/constants';
import { getBiginConnection } from '../common/request';
import { biginRecords } from '../common/records';
import { biginOutputSchemas } from '../common/output-schemas';

export const addNote = createAction({
  auth: biginAuth,
  name: 'addNote',
  classification: 'WRITE',
  displayName: 'Add Note',
  description: 'Adds a note to a Bigin record',
  audience: 'both',
  outputSchema: biginOutputSchemas.addNoteResult,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Record', icon: 'file', props: ['module', 'recordId'] },
    { key: 'note', display: 'section', label: 'Note', icon: 'text', props: ['title', 'content'] },
  ],
  aiMetadata: {
    description:
      'Adds a note to an existing Bigin record (contact, company, deal, product, task, event or call) by module and record id. Not idempotent: each call adds another note. Returns the new note id.',
    idempotent: false,
  },
  props: {
    module: Property.StaticDropdown({
      displayName: 'Record Type',
      required: true,
      options: { options: BIGIN_RECORD_MODULES },
    }),
    recordId: Property.ShortText({
      displayName: 'Record ID',
      description: 'Use the ID from a search or trigger step',
      placeholder: '6913232000000583260',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Note Title',
      placeholder: 'Call summary',
      required: false,
    }),
    content: Property.LongText({
      displayName: 'Note Content',
      required: true,
    }),
  },
  async run(context) {
    const { module, recordId, title, content } = context.propsValue;
    if (content.trim() === '') throw new Error('Note Content must not be empty.');
    return biginRecords.addNote({
      connection: getBiginConnection(context.auth),
      module,
      id: recordId.trim(),
      title: title ?? undefined,
      content,
    });
  },
});
