import { createAction, Property } from '@activepieces/pieces-framework';
import { odooAuth } from '../auth';
import { OdooClient } from '../common/client';
import { odooOperations } from '../common/operations';
import { odooProps } from '../common/props';
import { odooInput } from '../common/values';
import { runMethodOutputSchema } from '../output-schemas';

export const runRecordActionAction = createAction({
  auth: odooAuth,
  name: 'run_record_action',
  classification: 'WRITE',
  displayName: 'Run Record Action',
  description: 'Run a button action on a record, like confirming a quotation.',
  audience: 'human',
  aiMetadata: {
    description:
      'Calls a public business method on one Odoo record (for example action_confirm on sale.order, action_post on account.move, action_set_won on crm.lead, action_archive). Methods that return nothing are reported as success. unlink, write, update, create, name_create, load, web_save, copy, browse, sudo, with_user, with_context, with_env and private (_) methods are refused; use Delete Record, Custom Update Record, Custom Create Record or Get Record instead. This list steers you to the right action; it is not a security boundary, and Odoo access rights of the connected user still decide what the call may do. Not idempotent: most actions fail or repeat their effect when run twice.',
    idempotent: false,
  },
  outputSchema: runMethodOutputSchema,
  props: {
    model: odooProps.modelDropdown(),
    record_id: odooProps.recordDropdown(),
    method: Property.ShortText({
      displayName: 'Action',
      description: 'Button method name. In developer mode, hover a button to see it.',
      placeholder: 'action_confirm',
      required: true,
    }),
    kwargs: Property.Json({
      displayName: 'Extra Arguments',
      description: 'Named arguments as a JSON object.',
      required: false,
    }),
  },
  async run(context) {
    const model = odooInput.toModelName(context.propsValue.model);
    const id = odooInput.toId({ value: context.propsValue.record_id, label: 'Record' });
    const method = odooInput.toMethodName({ value: context.propsValue.method, actions: HUMAN_ACTIONS });
    const kwargs = odooInput.parseObject({ value: context.propsValue.kwargs, label: 'Extra Arguments', allowEmpty: true });
    const client = OdooClient.fromAuth({ auth: context.auth.props });
    return odooOperations.runMethod({ client, model, method, ids: [id], args: [], kwargs });
  },
});

const HUMAN_ACTIONS = { delete: 'Delete Record', update: 'Custom Update Record', create: 'Custom Create Record', read: 'Get Record' };
