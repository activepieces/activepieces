import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { deftformAuth } from '../auth';
import { deftformApiCall, DeftformCommon, getFieldUuid } from '../common';

export const getFormFields = createAction({
    auth: deftformAuth,
    name: 'get_form_fields',
    classification: 'READ',
    displayName: 'Get Form Fields',
    description: 'Retrieves only the fields of a specific form. Great for understanding the structure before building automations.',
    audience: 'both',
    aiMetadata: { description: 'Fetch the field definitions of one form (label, type, required flag, options, validation). Use it to learn a form schema before submitting a response with Add Form Response, since that action keys values by field UUID. Requires the form id. Read-only and idempotent.', idempotent: true },
    props: {
        formId: DeftformCommon.formDropdown,
    },
    async run(context) {
        const response = await deftformApiCall<{ data: unknown[] }>({
            token: context.auth.secret_text,
            method: HttpMethod.GET,
            path: `/forms/${context.propsValue.formId}/fields`,
        });

        return response.body.data.map((field) => {
            const f = field as Record<string, unknown>;
            return {
                id: f['id'] ?? null,
                uuid: getFieldUuid(f),
                name: f['name'] ?? null,
                label: f['label'] ?? null,
                type: f['type'] ?? null,
                required: f['required'] ?? null,
                options: Array.isArray(f['options']) ? f['options'] : null,
                default_value: f['default_value'] ?? null,
                placeholder: f['placeholder'] ?? null,
                validation: f['validation'] ?? null,
            };
        });
    },
});
