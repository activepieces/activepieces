import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const declareCertificationFolderToTake = createAction({
  auth: wedofAuth,
  name: 'declareCertificationFolderToTake',
  classification: 'WRITE',
  displayName: 'Passer à « Prêt à passer » le dossier de certification',
  description:
    "Enregistre que le candidat peut passer l'examen, avec ses dates et son lieu.",
  audience: 'both',
  aiMetadata: {
    description:
      "Transition a Wedof certification folder into the 'toTake' (ready-to-take) state, optionally recording enrollment/exam dates, exam type and place, and a third-time accommodation flag. Pick this when the candidate is cleared to sit the exam; it follows the certification-folder state machine (typically after 'registered') and is not idempotent — re-running re-posts the transition. Requires the folder's externalId.",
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
      width: 'half',
    }),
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
    examinationType: { ...wedofCommon.examinationType, width: 'half' },
    examinationPlace: Property.ShortText({
      displayName: "Lieu de l'examen",
      required: false,
    }),
    tiersTemps: Property.StaticDropdown({
      displayName: 'Tiers temps',
      description: "Indique si le candidat a besoin d'un tiers temps.",
      required: true,
      display: 'cards',
      options: {
          disabled: false,
          options: [
            {
              label: "Non",
              value: false,
            },
            {
              label: 'Oui',
              value: true,
            },
          ],
        },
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
    { key: 'exam', display: 'section', label: 'Examen', icon: 'calendar', props: ['tiersTemps', 'enrollmentDate', 'examinationType', 'examinationDate', 'examinationEndDate', 'examinationPlace'] },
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
      tiersTemps: context.propsValue.tiersTemps,
      comment: context.propsValue.comment,
    };
    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/certificationFolders/' +
          context.propsValue.externalId +
          '/take',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
