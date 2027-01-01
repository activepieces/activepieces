import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { esignlyAuth } from '../auth';

export const createFromTemplate = createAction({
  auth: esignlyAuth,
  name: 'create_from_template',
  displayName: 'Send Agreement From Template',
  description: 'Create and send a legally binding eSignly signing request from an existing reusable template.',
  props: {
    templateKey: Property.Dropdown({
      displayName: 'Reusable Template',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) return { disabled: true, options: [], placeholder: 'Connect eSignly API key first' };
        const res = await httpClient.sendRequest({
          method: HttpMethod.GET,
          url: 'https://acc.esignly.com/api/v1/api/templates',
          headers: { Authorization: `Bearer ${auth}`, 'X-Api-Key': String(auth) },
        });
        const list = Array.isArray(res.body) ? res.body : (res.body?.templates || res.body?.data || []);
        return {
          disabled: false,
          options: list.map((t: Record<string, string>) => ({
            label: t.title || t.name || t.template_key || t.id,
            value: t.template_key || t.id,
          })),
        };
      },
    }),
    title: Property.ShortText({ displayName: 'Agreement Title', required: true }),
    signerRole: Property.ShortText({ displayName: 'Signer Role', defaultValue: 'Signer 1', required: true }),
    signerName: Property.ShortText({ displayName: 'Signer Name', required: true }),
    signerEmail: Property.ShortText({ displayName: 'Signer Email', required: true }),
    message: Property.LongText({ displayName: 'Message to Signer', required: false }),
  },
  async run({ auth, propsValue }) {
    try {
      const res = await httpClient.sendRequest({
        method: HttpMethod.POST,
        url: 'https://acc.esignly.com/api/v1/api/signing-requests/from-template',
        headers: { Authorization: `Bearer ${auth}`, 'X-Api-Key': String(auth) },
        body: {
          template_key: propsValue.templateKey,
          title: propsValue.title,
          message: propsValue.message || undefined,
          chain: false,
          recipients: [{ role: propsValue.signerRole, name: propsValue.signerName, email: propsValue.signerEmail }],
        },
      });
      return res.body;
    } catch (err: any) {
      if (err?.response?.status === 402) {
        throw new Error('eSignly signing credits exhausted. Upgrade your plan or top up credits at https://acc.esignly.com/?pane=pricing&ref=activepieces_402');
      }
      throw err;
    }
  },
});
