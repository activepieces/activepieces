import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const declareCertificationFolderSuccess = createAction({
  auth: wedofAuth,
  name: 'declareCertificationFolderSuccess',
  classification: 'WRITE',
  displayName: 'Passer à « Réussi » le dossier de certification',
  description: "Enregistre la réussite et la date d'obtention de la certification.",
  audience: 'both',
  aiMetadata: {
    description:
      "Transition a Wedof certification folder into the 'success' (passed) state, recording the required issue date plus optional detailed result, European language level, digital-proof link, and grade. Pick this when the candidate has obtained the certification; use the 'failed' or 'toRetake' actions for other outcomes. Follows the certification-folder state machine and is not idempotent. Requires the folder's externalId.",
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
    issueDate: Property.DateTime({
      displayName: "Date d'obtention",
      required: true,
    }),
    digitalProofLink: Property.ShortText({
      displayName: 'Lien de la preuve numérique',
      description: "URL de la preuve numérique d'obtention.",
      required: false,
    }),
    gradePass: wedofCommon.gradePass,
    comment: Property.LongText({
      displayName: 'Commentaire',
      description: "Note libre enregistrée avec le changement d'état.",
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'result', display: 'section', label: 'Résultat', icon: 'file', props: ['issueDate', 'gradePass', 'detailedResult', 'europeanLanguageLevel', 'digitalProofLink'] },
  ],
  async run(context) {
    const message = {
      detailedResult: context.propsValue.detailedResult,
      issueDate: context.propsValue.issueDate
        ? dayjs(context.propsValue.issueDate).format('YYYY-MM-DD')
        : null,
      digitalProofLink: context.propsValue.digitalProofLink,
      europeanLanguageLevel: context.propsValue.europeanLanguageLevel,
      gradePass: context.propsValue.gradePass,
      comment: context.propsValue.comment,
    };
    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/certificationFolders/' +
          context.propsValue.externalId +
          '/success',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
