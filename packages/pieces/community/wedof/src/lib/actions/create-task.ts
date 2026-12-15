import { wedofAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofCommon } from '../common/wedof';
import dayjs from 'dayjs';

export const createTask = createAction({
  auth: wedofAuth,
  name: 'createTask',
  classification: 'WRITE',
  displayName: "Créer une tâche",
  description: "Crée une tâche sur un dossier de formation, de certification ou une proposition.",
  audience: 'both',
  aiMetadata: {
    description:
      "Create a task (activity) attached to a Wedof folder — a certification folder, registration folder, or commercial proposal — with title, optional due date, type, Qualiopi indicators, description, owner email, and link. Pick this to add a to-do/reminder against a specific record; each call creates a new task, so it is not idempotent. Requires the folder type (entityClass), the record's externalId, and the owner's email.",
    idempotent: false,
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['entityClass', 'externalId'] },
    { key: 'task', display: 'section', label: 'Tâche', icon: 'text', props: ['title', 'type', 'qualiopiIndicators', 'description'] },
    { key: 'owner', display: 'section', label: 'Responsable', icon: 'user', props: ['userEmail', 'link'] },
    { key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['dueDate'] },
  ],
  props: {
    entityClass: Property.StaticDropdown({
      displayName: 'Type de dossier',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Certification', value: 'CertificationFolder' },
          { label: 'Formation', value: 'RegistrationFolder' },
          { label: 'Proposition', value: 'Proposal' },
        ],
        disabled: false,
      },
    }),
    externalId: Property.ShortText({
      displayName: 'N° du dossier',
      description: 'Numéro externalId du dossier, souvent repris d\'une étape précédente.',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Titre de la tâche',
      required: true,
    }),
    type: wedofCommon.tasks,
    qualiopiIndicators: wedofCommon.qualiopiIndicators,
    description: Property.ShortText({
      displayName: 'Description',
      required: false,
    }),
    userEmail: Property.ShortText({
      displayName: 'E-mail du responsable',
      placeholder: 'nom@organisme.fr',
      required: true,
    }),
    link: Property.ShortText({
      displayName: 'Lien',
      required: false,
    }),
    dueDate: Property.DateTime({
      displayName: "Date d'échéance",
      required: false,
    }),
  },
  async run(context) {
    const message = {
        title: context.propsValue.title ?? null,
        dueDate: context.propsValue.dueDate ? dayjs(context.propsValue.dueDate) : null,
        eventEndTime: null,
        type: context.propsValue.type,
        qualiopiIndicators: context.propsValue.qualiopiIndicators,
        description: context.propsValue.description ?? null,
        userEmail: context.propsValue.userEmail ?? null,
        link: context.propsValue.link ?? null,
        eventTime: null,
        origin: "manual",
      };
      return (
        await httpClient.sendRequest({
          method: HttpMethod.POST,
          url:
            wedofCommon.baseUrl +
            '/activities/' +
            context.propsValue.entityClass +
            '/'+ context.propsValue.externalId,
          body: message,
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': context.auth.secret_text,
          },
        })
      ).body;
  },
});
