import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const cancelRegistrationFolder = createAction({
  auth: wedofAuth,
  name: 'cancelRegistrationFolder',
  classification: 'DESTRUCTIVE',
  displayName: 'Annuler le dossier de formation',
  description: 'Annule le dossier de formation en indiquant le motif.',
  audience: 'both',
  aiMetadata: {
    description:
      "Cancels a training registration folder, recording a required cancellation reason code and an optional explanatory note. Not idempotent: it advances the folder's lifecycle to a canceled state and should be called once. Distinct from refusing a folder, which uses a separate action and reason set.",
    idempotent: false,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de formation',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    code: Property.Dropdown({
      auth: wedofAuth,
      displayName: "Motif de l'annulation",
      required: true,
      refreshers: ['auth'],
      refreshOnSearch: false,
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            options: [],
          };
        }
        const response = (
          await httpClient.sendRequest({
            method: HttpMethod.GET,
            url:
              wedofCommon.baseUrl + '/registrationFoldersReasons?type=canceled',
            headers: {
              'Content-Type': 'application/json',
              'X-Api-Key': auth.secret_text,
            },
          })
        ).body;
        const reasons = response.map(
          (reason: { label: string; code: string }) => {
            return { label: reason.label, value: reason.code };
          }
        );
        return {
          disabled: false,
          options: reasons,
        };
      },
    }),
    description: Property.LongText({
      displayName: 'Explication',
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'reason', display: 'section', label: 'Motif', icon: 'tag', props: ['code', 'description'] },
  ],
  async run(context) {
    const message = {
      code: context.propsValue.code,
      description: context.propsValue.description,
    };

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/registrationFolders/' +
          context.propsValue.externalId +
          '/cancel',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
