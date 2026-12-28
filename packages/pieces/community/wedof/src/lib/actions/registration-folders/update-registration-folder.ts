import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import {
  createAction,
  MarkdownVariant,
  Property,
  DynamicPropsValue,
} from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const updateRegistrationFolder = createAction({
  auth: wedofAuth,
  name: 'updateRegistrationFolder',
  classification: 'WRITE',
  displayName: 'Mettre à jour un dossier de formation',
  description: "Met à jour les informations modifiables d'un dossier de formation.",
  audience: 'both',
  aiMetadata: {
    description:
      "Updates editable fields on a single training registration folder (price, session start/end dates, notes, public description, completion rate, durations, tags); only the fields explicitly selected are sent. Idempotent: re-sending the same values leaves the folder unchanged. Note that tags are replaced wholesale, so include any existing tags you wish to keep. For changing only the completion rate, the dedicated update-completion-rate action is also available.",
    idempotent: true,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de formation',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    info: Property.MarkDown({
      value:
        'Seuls les champs choisis sont modifiés. Un champ choisi laissé vide est effacé.',
      variant: MarkdownVariant.WARNING,
    }),
    fieldsToUpdate: Property.StaticMultiSelectDropdown({
      displayName: 'Champs à mettre à jour',
      required: true,
      options: {
        disabled: false,
        options: [
          {
            label: 'Prix de la formation',
            value: 'price',
          },
          {
            label: 'Date de début de la session de formation',
            value: 'sessionStartDate',
          },
          {
            label: 'Date de fin de la session de formation',
            value: 'sessionEndDate',
          },
          {
            label: 'Notes privées',
            value: 'notes',
          },
          {
            label: 'Description publique',
            value: 'description',
          },
          {
            label: "Taux d'assiduité",
            value: 'completionRate',
          },
          {
            label: 'Durée de la formation',
            value: 'indicativeDuration',
          },
          {
            label: 'Heures par semaine',
            value: 'weeklyDuration',
          },
          {
            label: 'Tags',
            value: 'tags',
          },
        ],
      },
    }),
    dynamicFields: Property.DynamicProperties(  {
      auth: wedofAuth,
      displayName: 'Champs sélectionnés',
      refreshers: ['fieldsToUpdate'],
      required: false,
      props: async ({ fieldsToUpdate }) => {
        const fields: DynamicPropsValue = {};
        const selectedFields = (fieldsToUpdate as string[]) || [];

        if (selectedFields.includes('price')) {
          fields['price'] = Property.Number({
            displayName: 'Prix de la formation',
            description: 'En euros.',
            required: false,
          });
        }

        if (selectedFields.includes('sessionStartDate')) {
          fields['sessionStartDate'] = Property.DateTime({
            displayName: 'Date de début de la session de formation',
            required: false,
          });
        }

        if (selectedFields.includes('sessionEndDate')) {
          fields['sessionEndDate'] = Property.DateTime({
            displayName: 'Date de fin de la session de formation',
            required: false,
          });
        }

        if (selectedFields.includes('notes')) {
          fields['notes'] = Property.LongText({
            displayName: 'Notes privées',
            description: "Non visibles par l'apprenant.",
            required: false,
          });
        }

        if (selectedFields.includes('description')) {
          fields['description'] = Property.LongText({
            displayName: 'Description publique',
            description: "Visible par l'apprenant.",
            required: false,
          });
        }

        if (selectedFields.includes('completionRate')) {
          fields['completionRate'] = Property.Number({
            displayName: "Taux d'assiduité",
            description:
              "Entier de 0 à 100 (%). Dossier en formation ou sorti uniquement.",
            required: false,
          });
        }

        if (selectedFields.includes('indicativeDuration')) {
          fields['indicativeDuration'] = Property.Number({
            displayName: 'Durée de la formation',
            description: 'En heures.',
            required: false,
          });
        }

        if (selectedFields.includes('weeklyDuration')) {
          fields['weeklyDuration'] = Property.Number({
            displayName: 'Heures par semaine',
            description: 'En heures, 99 au maximum.',
            required: false,
          });
        }

        if (selectedFields.includes('tags')) {
          fields['tags'] = Property.Array({
            displayName: 'Tags',
            description: 'Remplace tous les tags du dossier.',
            required: false,
          });
        }

        return fields;
      },
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'changes', display: 'section', label: 'Modifications', icon: 'sliders', props: ['info', 'fieldsToUpdate', 'dynamicFields'] },
  ],
  async run(context) {
    const { fieldsToUpdate, dynamicFields } = context.propsValue;
    const {
      price,
      sessionStartDate,
      sessionEndDate,
      notes,
      description,
      completionRate,
      indicativeDuration,
      weeklyDuration,
      tags,
    } = dynamicFields || {};

    const message: Record<string, unknown> = {};
    const selectedFields = (fieldsToUpdate as string[]) || [];
    let priceChange: Record<string, unknown> | null = null;
    let trainingActionInfo: Record<string, unknown> | null = null;

    selectedFields.forEach((fieldName) => {
      switch (fieldName) {
        case 'price':
          if (!priceChange) priceChange = {};
          priceChange['price'] = price !== undefined ? price : null;
          break;
        case 'sessionStartDate':
          if (!trainingActionInfo) trainingActionInfo = {};
          trainingActionInfo['sessionStartDate'] = sessionStartDate
            ? dayjs(sessionStartDate).format('YYYY-MM-DD')
            : null;
          break;
        case 'sessionEndDate':
          if (!trainingActionInfo) trainingActionInfo = {};
          trainingActionInfo['sessionEndDate'] = sessionEndDate
            ? dayjs(sessionEndDate).format('YYYY-MM-DD')
            : null;
          break;
        case 'completionRate':
          if (!trainingActionInfo) trainingActionInfo = {};
          trainingActionInfo['completionRate'] =
            completionRate !== undefined ? completionRate : null;
          break;
        case 'indicativeDuration':
          if (!trainingActionInfo) trainingActionInfo = {};
          trainingActionInfo['indicativeDuration'] =
            indicativeDuration !== undefined ? indicativeDuration : null;
          break;
        case 'weeklyDuration':
          if (!trainingActionInfo) trainingActionInfo = {};
          trainingActionInfo['weeklyDuration'] =
            weeklyDuration !== undefined ? weeklyDuration : null;
          break;
        case 'notes':
          message['notes'] = notes || null;
          break;
        case 'description':
          message['description'] = description || null;
          break;
        case 'tags':
          message['tags'] = tags && tags.length > 0 ? (tags as string[]) : null;
          break;
      }
    });

    if (priceChange) {
      message['priceChange'] = priceChange;
    }
    if (trainingActionInfo) {
      message['trainingActionInfo'] = trainingActionInfo;
    }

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
