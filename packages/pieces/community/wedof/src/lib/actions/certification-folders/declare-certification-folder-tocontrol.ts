import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const declareCertificationFolderToControl = createAction({
  auth: wedofAuth,
  name: 'declareCertificationFolderToControl',
  classification: 'WRITE',
  displayName: 'Passer à « À contrôler » le dossier de certification',
  description: "Enregistre que l'examen a eu lieu et attend un contrôle.",
  audience: 'both',
  aiMetadata: {
    description:
      "Transition a Wedof certification folder into the 'toControl' (to-be-reviewed) state, requiring the exam date and exam type plus optional enrollment/end dates, place, and comment. Pick this when the exam has been taken and the folder awaits review before a success/failure decision. Follows the certification-folder state machine and is not idempotent. Requires the folder's externalId.",
    idempotent: false,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de certification',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    enrollmentDate: Property.DateTime({
      displayName: "Date d'inscription",
      required: false,
    }),
    examinationDate: Property.DateTime({
      displayName: "Date de début de l'examen",
      required: true,
      width: 'half',
    }),
    examinationEndDate: Property.DateTime({
      displayName: "Date de fin de l'examen",
      required: false,
      width: 'half',
    }),
    examinationType: Property.StaticDropdown({
      displayName: "Type de passage de l'examen",
      required: true,
      display: 'cards',
      defaultValue: {
        value: 'A_DISTANCE',
        label: 'À distance',
      },
      options: {
        options: [
          {
            value: 'A_DISTANCE',
            label: 'À distance',
          },
          {
            value: 'EN_PRESENTIEL',
            label: 'En présentiel',
          },
          {
            value: 'MIXTE',
            label: 'Mixte',
          },
        ],
        disabled: false,
      },
    }),
    examinationPlace: Property.ShortText({
      displayName: "Lieu de l'examen",
      required: false,
    }),
    comment: Property.LongText({
      displayName: 'Commentaire',
      description: "Note libre enregistrée avec le changement d'état.",
      required: false,
      advanced: true,
    }),
  },

  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'exam', display: 'section', label: 'Examen', icon: 'calendar', props: ['examinationType', 'enrollmentDate', 'examinationDate', 'examinationEndDate', 'examinationPlace'] },
  ],
  async run(context) {
    const message = {
      enrollmentDate: context.propsValue.enrollmentDate
        ? dayjs(context.propsValue.enrollmentDate).format('YYYY-MM-DD')
        : null,
      examinationDate: context.propsValue.examinationDate
        ? dayjs(context.propsValue.examinationDate).format('YYYY-MM-DD')
        : null,
      examinationEndDate: context.propsValue.examinationEndDate
        ? dayjs(context.propsValue.examinationEndDate).format('YYYY-MM-DD')
        : null,
      examinationType: context.propsValue.examinationType,
      examinationPlace: context.propsValue.examinationPlace,
      comment: context.propsValue.comment,
    };
    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/certificationFolders/' +
          context.propsValue.externalId +
          '/control',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
