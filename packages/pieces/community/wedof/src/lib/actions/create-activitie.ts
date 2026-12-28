import { wedofAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofCommon } from '../common/wedof';
import dayjs from 'dayjs';

export const createActivitie = createAction({
  auth: wedofAuth,
  name: 'createActivitie',
  classification: 'WRITE',
  displayName: "Créer une activité",
  description: "Crée une activité sur un dossier de formation, de certification ou une proposition.",
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new activity (task) on a Wedof file, identified by the file type (certification folder, registration/training folder, or commercial proposal) and its externalId. Each call appends a fresh activity, so it is not idempotent and repeated calls create duplicates. Requires a title, owner email, and start date.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['entityClass', 'externalId'] },
    { key: 'activity', display: 'section', label: 'Activité', icon: 'text', props: ['title', 'type', 'qualiopiIndicators', 'description'] },
    { key: 'owner', display: 'section', label: 'Responsable', icon: 'user', props: ['userEmail', 'link'] },
    { key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['eventTime', 'eventEndTime'] },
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
      displayName: "Titre de l'activité",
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
    eventTime: Property.DateTime({
      displayName: 'Date de début',
      required: true,
      width: 'half',
    }),
    eventEndTime: Property.DateTime({
      displayName: 'Date de fin',
      required: false,
      width: 'half',
    }),
  },
  async run(context) {
    const message = {
        title: context.propsValue.title ?? null,
        eventEndTime: context.propsValue.eventEndTime ? dayjs(context.propsValue.eventEndTime) : null,
        type: context.propsValue.type,
        qualiopiIndicators: context.propsValue.qualiopiIndicators,
        description: context.propsValue.description ?? null,
        userEmail: context.propsValue.userEmail ?? null,
        link: context.propsValue.link ?? null,
        eventTime: context.propsValue.eventTime ? dayjs(context.propsValue.eventTime) : null,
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
