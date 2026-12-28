import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const updateCompletionRate = createAction({
  auth: wedofAuth,
  name: 'updateCompletionRate',
  classification: 'WRITE',
  displayName: "Mettre à jour l'assiduité d'un apprenant",
  description: "Met à jour le taux d'assiduité d'un apprenant sur un dossier de formation.",
  audience: 'both',
  aiMetadata: {
    description:
      "Sets a learner's attendance/progress completion rate (an integer 0-100 percent) on a single training registration folder. Idempotent: it overwrites the stored rate, so repeating with the same value is safe. Only valid while the folder is in the 'in training' or 'terminated' state. Use this when only the completion rate needs changing; use the general update-folder action for multiple fields.",
    idempotent: true,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de formation',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    completionRate: Property.Number({
      displayName: "Taux d'assiduité",
      description:
        "Entier de 0 à 100 (%). Dossier en formation ou sorti uniquement.",
      required: true,
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'attendance', display: 'section', label: 'Assiduité', icon: 'sliders', props: ['completionRate'] },
  ],
  async run(context) {
    const message = {
        completionRate: context.propsValue.completionRate,
    };
    return (
      await httpClient.sendRequest({
        method: HttpMethod.PUT,
        body: message,
        url:
          wedofCommon.baseUrl +
          '/registrationFolders/' +
          context.propsValue.externalId,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
