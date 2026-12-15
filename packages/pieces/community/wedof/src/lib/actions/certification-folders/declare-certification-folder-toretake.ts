import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const declareCertificationFolderToRetake = createAction({
  auth: wedofAuth,
  name: 'declareCertificationFolderToRetake',
  classification: 'WRITE',
  displayName: 'Passer à « À repasser » le dossier de certification',
  description: "Enregistre que le candidat doit repasser l'examen, avec les nouvelles dates.",
  audience: 'both',
  aiMetadata: {
    description:
      "Transition a Wedof certification folder into the 'toRetake' state when the candidate must resit the exam, optionally recording the detailed result, European language level, re-exam dates, place, and type. Pick this for a retake rather than declaring success/failure outright; it follows the certification-folder state machine and is not idempotent. Requires the folder's externalId.",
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
    examinationDate: Property.DateTime({
      displayName: "Date de début de l'examen",
      required: false,
      width: 'half',
    }),
    examinationEndDate: Property.DateTime({
      displayName: "Date de fin de l'examen",
      required: false,
      width: 'half',
    }),
    examinationPlace: Property.ShortText({
      displayName: "Lieu de l'examen",
      required: false,
    }),
    examinationType: wedofCommon.examinationType,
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
    { key: 'retake', display: 'section', label: 'Nouvel examen', icon: 'calendar', props: ['examinationType', 'examinationDate', 'examinationEndDate', 'examinationPlace'] },
  ],

  async run(context) {
     const message = {
      detailedResult: context.propsValue.detailedResult,
      europeanLanguageLevel: context.propsValue.europeanLanguageLevel,
      examinationDate: context.propsValue.examinationDate
        ? dayjs(context.propsValue.examinationDate).format('YYYY-MM-DD')
        : null,
      examinationEndDate: context.propsValue.examinationEndDate
        ? dayjs(context.propsValue.examinationEndDate).format('YYYY-MM-DD')
        : null,
      examinationPlace: context.propsValue.examinationPlace,
      examinationType: context.propsValue.examinationType,
      comment: context.propsValue.comment,
    };

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/certificationFolders/' +
          context.propsValue.externalId +
          '/retake',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
