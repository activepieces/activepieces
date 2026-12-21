import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { dynamicsCRMAuth } from '../auth';
import { DynamicsCRMCommon, dynamicsCommonInternals, makeClient } from '../common';
import { odata } from '../common/odata';
import { noteOutputSchema } from '../common/output-schemas';

export const addNoteAction = createAction({
  auth: dynamicsCRMAuth,
  name: 'add_note',
  classification: 'WRITE',
  displayName: 'Add Note',
  description: 'Adds a note, with an optional file, to a record.',
  audience: 'human',
  aiMetadata: {
    description: 'Adds a note (annotation) to a Dynamics 365 record. Each call adds a new note.',
    idempotent: false,
  },
  props: {
    entityType: dynamicsCommonInternals.tableDropdown({
      displayName: 'Table',
      description: 'The table of the record the note belongs to.',
      required: true,
      include: (entity) => entity.HasNotes === true,
    }),
    recordId: DynamicsCRMCommon.recordId,
    noteInfo: Property.MarkDown({ value: 'Set at least one of Title, Text or Attachment.', variant: MarkdownVariant.INFO }),
    subject: Property.ShortText({ displayName: 'Title', required: false }),
    text: Property.LongText({ displayName: 'Text', required: false }),
    file: Property.File({ displayName: 'Attachment', required: false }),
  },
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Attach To', icon: 'inbox', props: ['entityType', 'recordId'] },
    { key: 'note', display: 'section', label: 'Note', icon: 'text', props: ['noteInfo', 'subject', 'text', 'file'] },
  ],
  outputSchema: noteOutputSchema,
  async run(context) {
    const { entityType, recordId, subject, text, file } = context.propsValue;
    const attachment = odata.readFile(file);
    if (!subject && !text && !attachment) {
      throw new Error('Set a title, text or attachment for the note.');
    }
    return await makeClient(context.auth).addNote({
      regardingEntitySet: entityType,
      regardingId: recordId,
      subject,
      text,
      file: attachment,
    });
  },
});
