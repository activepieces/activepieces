import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const declareCertificationFolderFailed = createAction({
  auth: wedofAuth,
  name: 'declareCertificationFolderFailed',
  classification: 'WRITE',
  displayName: 'Passer à « Échoué » le dossier de certification',
  description: "Enregistre l'échec du candidat et le résultat détaillé de l'examen.",
  audience: 'both',
  aiMetadata: {
    description:
      "Transition a Wedof certification folder into the 'failed' state, optionally recording the detailed result, European language level, and a comment. Pick this when the candidate did not pass and will not resit; use 'toRetake' instead if a retake is planned. Follows the certification-folder state machine and is not idempotent. Requires the folder's externalId.",
    idempotent: false,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de certification',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    detailedResult: Property.ShortText({
      displayName: "Détail du résultat de l'examen",
      required: false,
    }),
    europeanLanguageLevel: wedofCommon.europeanLanguageLevel,
    comment: Property.LongText({
      displayName: 'Commentaire',
      description: "Note libre enregistrée avec le changement d'état.",
      required: false,
      advanced: true,
    }),
  },

  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'result', display: 'section', label: 'Résultat', icon: 'file', props: ['detailedResult', 'europeanLanguageLevel'] },
  ],

  async run(context) {
    const message = {
      detailedResult: context.propsValue.detailedResult,
      europeanLanguageLevel: context.propsValue.europeanLanguageLevel,
      comment: context.propsValue.comment,
    };

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/certificationFolders/' +
          context.propsValue.externalId +
          '/fail',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
