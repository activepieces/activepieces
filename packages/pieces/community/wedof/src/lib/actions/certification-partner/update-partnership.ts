import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import {
  createAction,
  Property,
  DynamicPropsValue,
  MarkdownVariant,
} from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const updatePartnership = createAction({
  auth: wedofAuth,
  name: 'updatePartnership',
  classification: 'WRITE',
  displayName: 'Mettre à jour le partenariat',
  description: 'Modifie les champs choisis d\'un partenariat.',
  audience: 'both',
  aiMetadata: {
    description:
      "Update an existing Wedof certification partnership, identified by the certification's certifInfo and the partner's SIRET. You select which fields to change (state, habilitation, compliance, comment, pending activation/revocation/suspension flags, amount, tags, metadata, training zones, skill sets); only those are sent. Idempotent field write, not a create — use create-partnership to establish a new partnership.",
    idempotent: true,
  },
  propertyGroups: [
    { key: 'partnership', display: 'section', label: 'Partenariat', icon: 'users', props: ['certifInfo', 'siret'] },
    { key: 'changes', display: 'section', label: 'Modifications', icon: 'sliders', props: ['info', 'fieldsToUpdate', 'dynamicFields'] },
  ],
  props: {
    certifInfo: Property.ShortText({
      displayName: 'N° certifInfo',
      description: 'Identifiant certifInfo de la certification.',
      required: true,
      width: 'half',
    }),
    siret: Property.ShortText({
      displayName: 'SIRET du partenaire',
      description: "SIRET à 14 chiffres de l'organisme partenaire.",
      placeholder: '12345678900012',
      required: true,
      width: 'half',
    }),
    info: Property.MarkDown({
      value: "Seuls les champs choisis sont modifiés. Un champ choisi laissé vide est effacé.",
      variant: MarkdownVariant.WARNING,
    }),
    fieldsToUpdate: Property.StaticMultiSelectDropdown({
      displayName: 'Champs à mettre à jour',
      required: true,
      options: {
        disabled: false,
        options: [
          {
            label: 'État du partenariat',
            value: 'state',
          },
          {
            label: 'Habilitation',
            value: 'habilitation',
          },
          {
            label: 'Commentaire',
            value: 'comment',
          },
          {
            label: "En attente d'activation",
            value: 'pendingActivation',
          },
          {
            label: 'En attente de révocation',
            value: 'pendingRevocation',
          },
          {
            label: 'En attente de suspension',
            value: 'pendingSuspension',
          },
          {
            label: 'Montant HT',
            value: 'amountHt',
          },
          {
            label: 'Conformité',
            value: 'compliance',
          },
          {
            label: 'Tags',
            value: 'tags',
          },
          {
            label: 'Métadonnées',
            value: 'metadata',
          },
          {
            label: 'Zone de formation',
            value: 'trainingsZone',
          },
          {
            label: 'Blocs de compétences',
            value: 'skillSets',
          },
        ],
      },
    }),
    dynamicFields: Property.DynamicProperties({
      auth: wedofAuth,
      displayName: 'Champs sélectionnés',
      refreshers: ['fieldsToUpdate'],
      required: false,
      props: async ({ fieldsToUpdate }) => {
        const fields: DynamicPropsValue = {};
        const selectedFields = (fieldsToUpdate as string[]) || [];

        if (selectedFields.includes('state')) {
          fields['state'] = wedofCommon.partnershipState;
        }

        if (selectedFields.includes('habilitation')) {
          fields['habilitation'] = wedofCommon.habilitation;
        }

        if (selectedFields.includes('comment')) {
          fields['comment'] = Property.LongText({
            displayName: 'Commentaire',
            required: false,
          });
        }

        if (selectedFields.includes('pendingActivation')) {
          fields['pendingActivation'] = Property.Checkbox({
            displayName: "En attente d'activation",
            required: false,
          });
        }

        if (selectedFields.includes('pendingRevocation')) {
          fields['pendingRevocation'] = Property.Checkbox({
            displayName: 'En attente de révocation',
            required: false,
          });
        }

        if (selectedFields.includes('pendingSuspension')) {
          fields['pendingSuspension'] = Property.Checkbox({
            displayName: 'En attente de suspension',
            required: false,
          });
        }

        if (selectedFields.includes('amountHt')) {
          fields['amountHt'] = Property.Number({
            displayName: 'Montant HT',
            description: 'Prix de vente du passage, en euros.',
            required: false,
          });
        }

        if (selectedFields.includes('compliance')) {
          fields['compliance'] = wedofCommon.compliance;
        }

        if (selectedFields.includes('tags')) {
          fields['tags'] = Property.Array({
            displayName: 'Tags',
            description: 'Remplace tous les tags du partenariat.',
            required: false,
          });
        }

        if (selectedFields.includes('metadata')) {
          fields['metadata'] = Property.Array({
            displayName: 'Métadonnées',
            required: false,
          });
        }

        if (selectedFields.includes('trainingsZone')) {
          fields['trainingsZone'] = Property.Array({
            displayName: 'Zone de formation',
            required: false,
          });
        }

        if (selectedFields.includes('skillSets')) {
          fields['skillSets'] = Property.Array({
            displayName: 'Blocs de compétences',
            required: false,
          });
        }

        return fields;
      },
    }),
  },
  async run(context) {
    const { fieldsToUpdate, dynamicFields } = context.propsValue;
    const {
      state,
      habilitation,
      comment,
      pendingActivation,
      pendingRevocation,
      pendingSuspension,
      amountHt,
      compliance,
      tags,
      metadata,
      trainingsZone,
      skillSets,
    } = dynamicFields || {};

    const message: Record<string, any> = {};
    const selectedFields = (fieldsToUpdate as string[]) || [];
    selectedFields.forEach((fieldName) => {
      switch (fieldName) {
        case 'state':
          message['state'] = state || null;
          break;
        case 'habilitation':
          message['habilitation'] = habilitation || null;
          break;
        case 'comment':
          message['comment'] = comment || null;
          break;
        case 'pendingActivation':
          message['pendingActivation'] =
            pendingActivation !== undefined ? pendingActivation : null;
          break;
        case 'pendingRevocation':
          message['pendingRevocation'] =
            pendingRevocation !== undefined ? pendingRevocation : null;
          break;
        case 'pendingSuspension':
          message['pendingSuspension'] =
            pendingSuspension !== undefined ? pendingSuspension : null;
          break;
        case 'amountHt':
          message['amountHt'] = amountHt !== undefined ? amountHt : null;
          break;
        case 'compliance':
          message['compliance'] = compliance || null;
          break;
        case 'tags':
          message['tags'] = tags && tags.length > 0 ? (tags as string[]) : null;
          break;
        case 'metadata':
          message['metadata'] =
            metadata && metadata.length > 0 ? (metadata as string[]) : null;
          break;
        case 'trainingsZone':
          message['trainingsZone'] =
            trainingsZone && trainingsZone.length > 0
              ? (trainingsZone as string[])
              : null;
          break;
        case 'skillSets':
          message['skillSets'] =
            skillSets && skillSets.length > 0 ? (skillSets as string[]) : null;
          break;
      }
    });

    return (
      await httpClient.sendRequest({
        method: HttpMethod.PUT,
        url:
          wedofCommon.baseUrl +
          '/certifications/' +
          context.propsValue.certifInfo +
          '/partners/' +
          context.propsValue.siret,
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
