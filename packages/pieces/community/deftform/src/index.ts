import { createPiece } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { PieceCategory } from '@activepieces/pieces-framework';
import { deftformAuth } from './lib/auth';
import { DeftformCommon } from './lib/common';
import { getWorkspaceDetails } from './lib/actions/get-workspace';
import { getAllForms } from './lib/actions/get-all-forms';
import { getFormFields } from './lib/actions/get-form-fields';
import { getFormResponses } from './lib/actions/get-form-responses';
import { getSubmissionPdf } from './lib/actions/get-submission-pdf';
import { addFormResponse } from './lib/actions/add-form-response';
import { updateFormSettings } from './lib/actions/update-form-settings';
import { newFormResponseTrigger } from './lib/triggers/new-form-response';

export { deftformAuth };

export const deftform = createPiece({
    displayName: 'Deftform',
    description: 'Build powerful forms and automate your workflow with Deftform.',
    minimumSupportedRelease: '0.88.2',
    logoUrl: 'https://cdn.activepieces.com/pieces/deftform.png',
    categories: [PieceCategory.FORMS_AND_SURVEYS],
    auth: deftformAuth,
    authors: ['cumonvip1', 'Talaljaber'],
    actions: [
        getWorkspaceDetails,
        getAllForms,
        getFormFields,
        getFormResponses,
        getSubmissionPdf,
        addFormResponse,
        updateFormSettings,
        createCustomApiCallAction({
            baseUrl: () => DeftformCommon.baseUrl,
            auth: deftformAuth,
            authMapping: async (auth) => ({
                Authorization: `Bearer ${auth.secret_text}`,
            }),
            props: {
                url: {
                    description: `Full URL, or a path relative to ${DeftformCommon.baseUrl}`,
                    placeholder: '/forms',
                },
            },
        }),
    ],
    triggers: [newFormResponseTrigger],
});
