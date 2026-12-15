import { createAction, Property } from "@activepieces/pieces-framework";
import Odoo from "../../commom/index";
import { odooAuth } from '../auth';
import { odooRpc } from '../common/client';

export default createAction({
    name: 'get_contacts',
    classification: 'SEARCH',
    auth: odooAuth,
    displayName: 'Get Contacts',
    description: 'Get people or companies, optionally by name.',
    audience: 'human',
    aiMetadata: { description: 'Reads contacts (res.partner records) from Odoo, scoped by a required type flag that selects either individual contacts or companies. Operates in two modes: leave the name blank to fetch all matching records, or supply a name to filter to partners whose name matches it. Read-only and idempotent. Use to look up or list Odoo contacts/companies before acting on them.', idempotent: true },
    props: {
        type: Property.StaticDropdown({
            displayName: 'Type',
            required: true,
            options: {
                options: [
                    {
                        label: "Person",
                        value: false,
                    },
                    {
                        label: "Company",
                        value: true,
                    },
                ],
            }
        }),
        name: Property.ShortText({
            displayName: 'Name',
            description: 'Part of the name, case-sensitive. Empty: all of this type.',
            required: false,
        }),
    },
    async run(context) {
        const odoo = new Odoo({
            url: context.auth.props.base_url,
            port: odooRpc.resolvePort(context.auth.props.port),
            db: context.auth.props.database,
            username: context.auth.props.username,
            password: context.auth.props.api_key,
        })

        try {
            await odoo.connect();

            if (context.propsValue['name'])
                return await odoo.getContact({ name: context.propsValue['name'], isCompany: context.propsValue['type'] })
            else
                return await odoo.getAllContacts({ isCompany: context.propsValue['type'] })
        } catch (err) {
            return err
        }
    }
});

