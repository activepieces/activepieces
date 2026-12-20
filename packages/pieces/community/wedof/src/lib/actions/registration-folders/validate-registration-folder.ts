import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const validateRegistrationFolder = createAction({
  auth: wedofAuth,
  name: 'validateRegistrationFolder',
  classification: 'WRITE',
  displayName: 'Valider le dossier de formation',
  description: 'Valide le dossier de formation, avec sa durée et son intensité.',
  audience: 'both',
  aiMetadata: {
    description:
      "Transitions a training registration folder into the 'validated' state, optionally supplying total training duration and weekly intensity. Not idempotent: it advances the folder's lifecycle and should be called once. The duration field is mandatory for France Travail (Pôle Emploi) funded folders.",
    idempotent: false,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de formation',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    indicativeDuration: Property.Number({
      displayName: 'Durée de la formation',
      description: 'En heures. Obligatoire pour un financement France Travail.',
      required: false,
      width: 'half',
    }),
    weeklyDuration: Property.Number({
      displayName: 'Heures par semaine',
      description: 'En heures.',
      required: false,
      width: 'half',
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'durations', display: 'section', label: 'Durées', icon: 'calendar', props: ['indicativeDuration', 'weeklyDuration'] },
  ],
  async run(context) {
    const message = {
      indicativeDuration: context.propsValue.indicativeDuration,
      weeklyDuration: context.propsValue.weeklyDuration,
    };

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/registrationFolders/' +
          context.propsValue.externalId +
          '/validate',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
