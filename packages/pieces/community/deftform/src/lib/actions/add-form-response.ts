import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { deftformAuth } from '../auth';
import { deftformApiCall, DeftformCommon } from '../common';

export const addFormResponse = createAction({
    auth: deftformAuth,
    name: 'add_form_response',
    classification: 'WRITE',
    displayName: 'Add Form Response',
    description: 'Submits a new response to a form. Deftform sends no notification emails for responses added this way.',
    audience: 'both',
    aiMetadata: { description: 'Programmatically submit a new response to a form. Use it to record form data on behalf of a respondent without going through the public form page; note it does not send the usual admin email notification. Requires the form id and a response-data object keyed by field UUID (use Get Form Fields to resolve UUIDs). Not idempotent: each call creates a separate submission.', idempotent: false },
    propertyGroups: [
        { key: 'destination', display: 'section', label: 'Send to', icon: 'send', props: ['formId'] },
        { key: 'answers', display: 'section', label: 'Answers', icon: 'text', props: ['answersInfo', 'responseData'] },
    ],
    props: {
        formId: DeftformCommon.formDropdown,
        answersInfo: Property.MarkDown({
            value: 'Deftform sends no emails for responses added here. For a file field, enter a link to the uploaded file.',
            variant: MarkdownVariant.INFO,
        }),
        responseData: Property.Object({
            displayName: 'Response Data',
            description: `Key: the field's "uuid" from Get Form Fields. Value: the answer.`,
            required: true,
        }),
    },
    async run(context) {
        const response = await deftformApiCall<{ data?: { id?: string; uuid?: string } }>({
            token: context.auth.secret_text,
            method: HttpMethod.POST,
            path: `/forms/${context.propsValue.formId}/response`,
            body: { data: context.propsValue.responseData },
        });

        return {
            id: response.body.data?.id ?? null,
            uuid: response.body.data?.uuid ?? null,
            message: 'Response submitted successfully.',
        };
    },
});
