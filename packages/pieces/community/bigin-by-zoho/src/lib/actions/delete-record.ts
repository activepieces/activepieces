import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { biginAuth } from '../auth';
import { BIGIN_RECORD_MODULES } from '../common/constants';
import { getBiginConnection } from '../common/request';
import { biginRecords } from '../common/records';
import { biginOutputSchemas } from '../common/output-schemas';

export const deleteRecord = createAction({
  auth: biginAuth,
  name: 'deleteRecord',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Record',
  description: 'Deletes a Bigin record',
  audience: 'both',
  outputSchema: biginOutputSchemas.deleteResult,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Record to Delete', icon: 'trash', props: ['module', 'recordId', 'recycleBinInfo'] },
  ],
  aiMetadata: {
    description:
      'Deletes one Bigin record (moves it to the recycle bin) by module and record id. Not idempotent: deleting the same id again fails with an error from Bigin.',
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
    recycleBinInfo: Property.MarkDown({
      value: 'Deleted records go to the recycle bin in Bigin.',
      variant: MarkdownVariant.INFO,
    }),
  },
  async run(context) {
    const id = context.propsValue.recordId.trim();
    if (id === '') throw new Error('Record ID must not be empty.');
    return biginRecords.delete({
      connection: getBiginConnection(context.auth),
      module: context.propsValue.module,
      id,
    });
  },
});
