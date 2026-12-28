import { wedofAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofCommon } from '../common/wedof';

export const listActivitiesAndTasks = createAction({
  auth: wedofAuth,
  name: 'listActivitiesAndTasks',
  classification: 'SEARCH',
  displayName: "Lister les activités et tâches d'un dossier",
  description: "Récupère les activités et tâches d'un dossier de formation ou de certification.",
  audience: 'both',
  aiMetadata: {
    description:
      'Lists all activities and tasks recorded on a single folder, which can be either a training (registration) folder or a certification folder selected via the folder-type input. Read-only and safe to repeat. Use to inspect the activity/task history of one specific folder by its number.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['entityClass', 'externalId'] },
  ],
  props: {
    entityClass: Property.StaticDropdown({
      displayName: 'Type de dossier',
      required: true,
      display: 'cards',
      options: {
        options: [
          { value: 'certificationFolders', label: 'Certification' },
          { value: 'registrationFolders', label: 'Formation' },
        ],
        disabled: false,
      },
    }),
    externalId: Property.ShortText({
      displayName: 'N° du dossier',
      description: 'Numéro externalId du dossier, souvent repris d\'une étape précédente.',
      required: true,
    }),
  },
  async run(context) {
    return (
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url:
          wedofCommon.baseUrl +
          '/activities/' +context.propsValue.entityClass+'/'+
          context.propsValue.externalId,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
