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
  loadRecordForEdit,
  loadUserOptions,
  recordToUpdateDropdown,
  tagsDropdown,
  usersDropdown,
} from '../common/props';
import { moduleFields } from '../common/module-fields';
import { biginApiService } from '../common/request';

export const updateCompany = createAction({
  auth: biginAuth,
  name: 'updateCompany',
  classification: 'WRITE',
  displayName: 'Update Company',
  description: 'Updates a company in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckWithMessage,
  propertyGroups: [
    {
      key: 'record',
      display: 'section',
      label: 'Company to Update',
      icon: 'users',
      props: ['companyId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'type',
      props: ['emptyFieldsInfo', 'companyDetails', 'tag'],
    },
  ],
  aiMetadata: { description: 'Updates an existing company (account) record in Bigin CRM, identified by selecting the company; its current fields are prepopulated and any you set are overwritten (owner, tags, billing address, and module-defined fields). Use to modify an organization that already exists. Idempotent: re-sending the same field values leaves the record in the same state.', idempotent: true },
  props: {
    companyId: recordToUpdateDropdown({
      displayName: 'Company',
      description:
        'Pick one to load its fields below. If you switch, the old values stay',
      module: 'Accounts',
      fields:
        'Owner,Account_Name,Phone,Website,Tag,Description,Billing_Street,Billing_State,Billing_Country,Billing_Code',
      toLabel: (record) =>
        typeof record['Account_Name'] === 'string' ? record['Account_Name'] : '',
      emptyMessage: 'No companies found',
    }),
    emptyFieldsInfo: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    owner: usersDropdown({
      description: 'Replaces the owner picked in Changes',
      advanced: true,
    }),
    companyDetails: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Company Details',
      description: 'These fields will be prepopulated with company data',
      refreshers: ['companyId', 'auth'],
      required: true,
      props: async ({ companyId, auth }): Promise<InputPropertyMap> => {
        if (!companyId || !auth) return {};
        const { access_token, data } = auth;

        const [company, fieldsResp, userOptions] = await Promise.all([
          loadRecordForEdit({ auth, module: 'Accounts', selected: companyId }),
          biginApiService.fetchModuleFields(
            access_token,
            data['api_domain'],
            'Accounts'
          ),
          loadUserOptions(auth),
        ]);

        return moduleFields.build({
          response: fieldsResp,
          record: company,
          skip: [],
          choices: { Owner: { displayName: 'Owner', options: userOptions } },
        });
      },
    }),
    tag: tagsDropdown({
      module: 'Accounts',
      description: 'Pick every tag the record should keep',
    }),
  },

  async run(context) {
    
      const company = JSON.parse(context.propsValue.companyId);
      const companyId = company.id;
      const updates = context.propsValue.companyDetails as Record<string, any>;

      const body: Record<string, any> = { id: companyId };

      for (const [apiName, value] of Object.entries(updates || {})) {
        if (
          value === undefined ||
          value === null ||
          (typeof value === 'string' && value.trim() === '') ||
          (Array.isArray(value) && value.length === 0)
        ) {
          continue;
        }
        if (apiName === 'Owner') {
          body['Owner'] = { id: value };
        } else if (apiName === 'Tag') {
          body['Tag'] = (value as any[]).map((t: any) => ({ name: t }));
        } else {
          body[apiName] = value;
        }
      }

      if (context.propsValue.owner) {
        body['Owner'] = { id: context.propsValue.owner };
      }
      if (
        context.propsValue.tag &&
        Array.isArray(context.propsValue.tag) &&
        context.propsValue.tag.length > 0
      ) {
        body['Tag'] = context.propsValue.tag.map((t: any) => ({ name: t }));
      }

      const response = await biginApiService.updateCompany(
        context.auth.access_token,
        context.auth.data['api_domain'],
        { data: [body] }
      );

      assertWriteSucceeded(response.data?.[0]);
      return {
        message: 'Company updated successfully',
        data: response.data[0],
      };
    
  },
});
