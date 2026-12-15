import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const declareRegistrationFolderServicedone = createAction({
  auth: wedofAuth,
  name: 'declareRegistrationFolderServicedone',
  classification: 'WRITE',
  displayName: 'Passer à « Service fait déclaré » le dossier de formation',
  description:
    'Déclare le service fait ; passe d\'abord par Sortie de formation si besoin.',
  audience: 'both',
  aiMetadata: {
    description:
      "Transitions a training registration folder into the 'service done declared' state, recording exit reason, exit date, and absence details. Works from either the 'in training' or 'terminated' state; from 'in training' it auto-passes through 'terminated' first. Not idempotent: it advances the folder's lifecycle and should be called once after training is complete.",
    idempotent: false,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de formation',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    absenceDuration: Property.Number({
      displayName: "Durée d'absence",
      description: 'En heures. 0 si aucune absence.',
      required: false,
      defaultValue: 0,
      width: 'half',
    }),
    forceMajeureAbsence: { ...wedofCommon.forceMajeureAbsence, width: 'half' },
    trainingDuration: Property.Number({
      displayName: 'Durée totale de la formation',
      description: "En heures, pour calculer le taux d'absence.",
      required: false,
      defaultValue: 0,
      width: 'half',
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
    date: Property.DateTime({
      displayName: 'Date de sortie de formation',
      description: 'Inutile si la date a déjà été indiquée à la sortie de formation.',
      required: false,
      width: 'half',
      defaultValue: dayjs(new Date()).format('YYYY-MM-DD'),
    }),
  },

  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'exit', display: 'section', label: 'Sortie de formation', icon: 'calendar', props: ['code', 'date', 'trainingDuration', 'absenceDuration', 'forceMajeureAbsence'] },
  ],
  async run(context) {
    const message = {
      absenceDuration: context.propsValue.absenceDuration ?? null,
      forceMajeureAbsence: context.propsValue.forceMajeureAbsence ?? null,
      trainingDuration: context.propsValue.trainingDuration ?? null,
      code: context.propsValue.code ?? null,
      date: context.propsValue.date ? dayjs(context.propsValue.date).format('YYYY-MM-DD') : null,
    };

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/registrationFolders/' +
          context.propsValue.externalId +
          '/serviceDone',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
