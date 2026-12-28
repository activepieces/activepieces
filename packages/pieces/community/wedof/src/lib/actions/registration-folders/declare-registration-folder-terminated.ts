import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const declareRegistrationFolderTerminated = createAction({
  auth: wedofAuth,
  name: 'declareRegistrationFolderTerminated',
  classification: 'WRITE',
  displayName: 'Passer à « Sorti de formation » le dossier de formation',
  description: 'Enregistre la sortie de formation, avec son motif et sa date.',
  audience: 'both',
  aiMetadata: {
    description:
      "Transitions a training registration folder into the 'terminated' (exited training) state, recording an exit date, a required exit reason code, and any absence duration. Not idempotent: it advances the folder's lifecycle and should be called once when training ends. To then declare the service done, use the service-done action instead.",
    idempotent: false,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de formation',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    date: Property.DateTime({
      displayName: 'Date de sortie de formation',
      required: false,
      width: 'half',
      defaultValue: dayjs(new Date()).format('YYYY-MM-DD'),
    }),
    code: Property.Dropdown({
      auth: wedofAuth,
      displayName: 'Motif de sortie',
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
              wedofCommon.baseUrl +
              '/registrationFoldersReasons?type=terminated',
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
    absenceDuration: Property.Number({
      displayName: "Durée d'absence",
      description: 'En heures. 0 si aucune absence.',
      required: false,
      defaultValue: 0,
      width: 'half',
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'exit', display: 'section', label: 'Sortie de formation', icon: 'calendar', props: ['code', 'date', 'absenceDuration'] },
  ],
  async run(context) {
    const message = {
      date: context.propsValue.date
        ? dayjs(context.propsValue.date).format('YYYY-MM-DD')
        : null,
      code: context.propsValue.code,
      absenceDuration: context.propsValue.absenceDuration,
    };

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/registrationFolders/' +
          context.propsValue.externalId +
          '/terminate',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
