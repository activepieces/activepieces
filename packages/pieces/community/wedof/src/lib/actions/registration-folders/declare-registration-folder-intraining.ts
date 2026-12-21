import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const declareRegistrationFolderIntraining = createAction({
  auth: wedofAuth,
  name: 'declareRegistrationFolderIntraining',
  classification: 'WRITE',
  displayName: 'Passer à « En formation » le dossier de formation',
  description: "Enregistre l'entrée en formation du dossier de formation.",
  audience: 'both',
  aiMetadata: {
    description:
      "Transitions a training registration folder into the 'in training' state, optionally recording the training start date. Not idempotent: it advances the folder's lifecycle and should be called once when training begins. Use the terminated and service-done actions for later lifecycle steps.",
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
      displayName: "Date d'entrée en formation",
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'entry', display: 'section', label: 'Entrée en formation', icon: 'calendar', props: ['date'] },
  ],
  async run(context) {
    const message = {
      date: context.propsValue.date
        ? dayjs(context.propsValue.date).format('YYYY-MM-DD')
        : null,
    };

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/registrationFolders/' +
          context.propsValue.externalId +
          '/inTraining',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
