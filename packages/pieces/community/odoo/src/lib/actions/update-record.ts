import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import Odoo from "../../commom/index";
import { odooAuth } from '../auth';
import { odooRpc } from '../common/client';
import { updateRecordOutputSchema } from '../output-schemas';

export default createAction({
    name: 'update_record',
    classification: 'WRITE',
    auth: odooAuth,
    displayName: 'Custom Update Record',
    description: 'Update fields on a record in any Odoo model.',
    audience: 'human',
    aiMetadata: { description: 'Overwrites fields on an existing Odoo record via the XML-RPC write call, given a model name, the target record id, and a JSON object of field names to new values. Requires a known record id (look it up first if needed). Idempotent — writing the same fields to the same id repeatedly leaves the record in the same state.', idempotent: true },
    outputSchema: updateRecordOutputSchema,
    props: {
        model: Property.ShortText({
            displayName: 'Model',
            description: 'Technical model name.',
            placeholder: 'res.partner',
            required: true,
            defaultValue: 'res.partner',
        }),
        recordId: Property.Number({
            displayName: 'Record ID',
            description: 'Find it in the record\'s URL in Odoo.',
            required: true,
        }),
        update_help: Property.MarkDown({
            value: 'Only the fields in the JSON change. An empty value clears that field.',
            variant: MarkdownVariant.INFO,
        }),
        fields: Property.Json({
            displayName: 'Fields and Values',
            description: 'Field names and new values as a JSON object.',
            required: true,
            defaultValue: {
                "email": "updatedemail@example.com"
            },
        })
    },
    async run(context) {
        const odoo = new Odoo({
            url: context.auth.props.base_url,
            port: odooRpc.resolvePort(context.auth.props.port),
            db: context.auth.props.database,
            username: context.auth.props.username,
            password: context.auth.props.api_key,
        });

        try {
            await odoo.connect();
            const fields = context.propsValue.fields;
            const recordId = context.propsValue.recordId;
            const model = context.propsValue.model;
            const result = await odoo.updateRecord({ model, recordId, fields });
            return { success: result };
        } catch (err) {
            return err;
        }
    }
});
