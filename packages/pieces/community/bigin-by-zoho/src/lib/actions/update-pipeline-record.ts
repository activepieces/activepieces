import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import {
  createAction,
  InputPropertyMap,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import {
  companyDropdown,
  contactsDropdown,
  layoutsDropdown,
  loadRecordForEdit,
  multiContactsDropdown,
  productsDropdown,
  recordToUpdateDropdown,
  SubPipelineorStageDropdown,
  tagsDropdown,
  usersDropdown,
} from '../common/props';
import { moduleFields } from '../common/module-fields';
import { biginApiService } from '../common/request';
import { formatDateOnly } from '../common/helpers';
import { recordChanges } from '../common/record-changes';

export const updatePipelineRecord = createAction({
  auth: biginAuth,
  name: 'updatePipeline',
  classification: 'WRITE',
  displayName: 'Update Pipeline Record',
  description: 'Updates a pipeline record in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyPipelineUpdate,
  propertyGroups: [
    {
      key: 'record',
      display: 'section',
      label: 'Pipeline Record to Update',
      icon: 'text',
      props: ['pipelineRecordId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'type',
      props: ['emptyFieldsInfo', 'pipelineDetails', 'owner', 'tag'],
    },
    {
      key: 'pipeline',
      display: 'section',
      label: 'Pipeline',
      icon: 'filter',
      props: ['pipeline', 'subPipeline', 'stage'],
    },
    {
      key: 'links',
      display: 'section',
      label: 'Linked Records',
      icon: 'users',
      props: [
        'accountName',
        'contactName',
        'secondaryContacts',
        'associatedProducts',
      ],
    },
  ],
  aiMetadata: { description: 'Updates an existing pipeline record (deal) in Bigin CRM, identified by selecting the record; any fields you set are overwritten (deal name, sub-pipeline, stage, amount, closing date, owner, company, contact, secondary contacts, associated products, tags). Use to advance a deal stage or revise its details. Idempotent: re-sending the same field values leaves the record in the same state.', idempotent: true },
  props: {
    pipelineRecordId: recordToUpdateDropdown({
      displayName: 'Pipeline Record',
      description:
        'Pick one to load its fields below. If you switch, the old values stay and are sent',
      module: 'Pipelines',
      fields:
        'Deal_Name,Stage,Owner,Description,Contact_Name,Account_Name,Amount,Closing_Date,Sub_Pipeline,Tag',
      toLabel: (record) =>
        typeof record['Deal_Name'] === 'string' ? record['Deal_Name'] : '',
      emptyMessage: 'No pipeline records found',
    }),
    emptyFieldsInfo: Property.MarkDown({
      value: 'Only the fields you change are sent. Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    pipelineDetails: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Pipeline Details',
      description: 'These fields will be prepopulated with pipeline data',
      refreshers: ['pipelineRecordId', 'auth'],
      required: true,
      props: async ({
        pipelineRecordId,
        auth,
      }): Promise<InputPropertyMap> => {
        if (!pipelineRecordId || !auth) return {};
        const { access_token, data } = auth;

        const [pipelineRecord, fieldsResp] = await Promise.all([
          loadRecordForEdit({
            auth,
            module: 'Pipelines',
            selected: pipelineRecordId,
          }),
          biginApiService.fetchModuleFields(
            access_token,
            data['api_domain'],
            'Pipelines'
          ),
        ]);

        return moduleFields.build({
          response: fieldsResp,
          record: pipelineRecord,
          skip: SEPARATE_INPUT_FIELDS,
        });
      },
    }),
    pipeline: layoutsDropdown({
      displayName: 'Pipeline',
      description: 'If you change it, also pick a Sub-Pipeline and Stage from the new pipeline',
      module: 'Pipelines',
    }),
    subPipeline: SubPipelineorStageDropdown({
      displayName: 'Sub-Pipeline',
      description: 'Part of the pipeline this deal goes into',
      fieldLabel: 'Sub Pipeline',
      required: false,
    }),
    stage: SubPipelineorStageDropdown({
      displayName: 'Stage',
      description: 'Where the deal is now',
      fieldLabel: 'Stage',
      required: false,
    }),
    owner: usersDropdown(),
    accountName: companyDropdown(),
    contactName: contactsDropdown(),
    secondaryContacts: multiContactsDropdown,
    associatedProducts: productsDropdown,
    tag: tagsDropdown({
      module: 'Pipelines',
      description: 'Pick every tag the record should keep',
    }),
  },
  async run({propsValue, auth}) {
    const pipelineData = recordChanges.parseSelection(propsValue.pipelineRecordId);
    const changes = recordChanges.pick({
      selected: propsValue.pipelineRecordId,
      values: propsValue.pipelineDetails,
      skip: SEPARATE_INPUT_FIELDS,
    });

    const payload: any = {
      ...toDetailFields(changes),
      id: pipelineData.id,
    };

    if (propsValue.owner) payload.Owner = { id: propsValue.owner };
    if (propsValue.accountName)
      payload.Account_Name = { id: propsValue.accountName };
    if (propsValue.contactName)
      payload.Contact_Name = { id: propsValue.contactName };

    if (propsValue.subPipeline)
      payload.Sub_Pipeline = propsValue.subPipeline;

    if (propsValue.stage) payload.Stage = propsValue.stage;
    if (propsValue.pipeline) {
      const pipeline = JSON.parse(propsValue.pipeline as any);
      payload.Pipeline = { id: pipeline.id, name: pipeline.name };
    }

    if (
      propsValue.associatedProducts &&
      propsValue.associatedProducts.length > 0
    ) {
      payload.Associated_Products = propsValue.associatedProducts.map(
        (product: any) => {
          const p = JSON.parse(product);
          return { id: p.id, name: p.name };
        }
      );
    }
    if (propsValue.tag && propsValue.tag.length > 0) {
      payload.Tag = propsValue.tag.map((t: any) => ({ name: t }));
    }
    
    const { access_token, data } = auth;
        const api_domain = data['api_domain'];

      const secondaries = Array.isArray(propsValue.secondaryContacts)
        ? propsValue.secondaryContacts
            .map((v) => String(v))
            .filter((id) => id !== propsValue.contactName)
        : [];
      if (secondaries.length === 0) {
        recordChanges.assertAny({ record: payload });
      }

      let pipelineRecord: unknown;
      if (recordChanges.hasAny({ record: payload })) {
        const response = await biginApiService.updatePipelineRecord(
          access_token,
          api_domain,
          { data: [payload] }
        );
        assertWriteSucceeded(response.data?.[0]);
        pipelineRecord = response.data[0];
      }

      if (secondaries.length > 0) {
        const contactsResponse = await biginApiService.updatePipelineRecord(
          access_token,
          api_domain,
          {
            data: [
              {
                id: pipelineData.id,
                Secondary_Contacts: secondaries.map((id) => ({ id })),
              },
            ],
          }
        );
        assertWriteSucceeded(contactsResponse.data?.[0]);
        pipelineRecord ??= contactsResponse.data[0];
      }

      return {
        message: 'Pipeline record updated successfully',
        pipelineRecord,
      };
   
  },
});

function toDetailFields(
  changes: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(changes).map(([apiName, value]) => [
      apiName,
      apiName === 'Closing_Date' && typeof value === 'string'
        ? formatDateOnly(value)
        : value,
    ])
  );
}

const SEPARATE_INPUT_FIELDS = [
  'Owner',
  'Account_Name',
  'Contact_Name',
  'Pipeline',
  'Sub_Pipeline',
  'Stage',
  'Associated_Products',
  'Secondary_Contacts',
];
