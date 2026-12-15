import { wedofAuth } from '../../auth';
import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofCommon } from '../../common/wedof';

export const createRegistrationFolder = createAction({
  auth: wedofAuth,
  name: 'createRegistrationFolder',
  classification: 'WRITE',
  displayName: 'Créer un dossier de formation hors CPF',
  description: 'Crée un dossier de formation hors CPF.',
  audience: 'both',
  aiMetadata: {
    description:
      "Creates a new non-CPF training registration folder for a given session and learner, with a price and funding type (individual, OPCO, Pôle Emploi, or company). Not idempotent: each call creates a separate folder. The Pôle Emploi fields are required only when the funding type is poleEmploi.",
    idempotent: false,
  },
  props: {
    sessionId: Property.Number({
      displayName: 'ID de la session',
      description: "ID technique de la session, pas son externalId.",
      required: true,
      width: 'half',
    }),
    attendeeId: Property.Number({
      displayName: "ID de l'apprenant",
      required: true,
      width: 'half',
    }),
    totalTTC: Property.Number({
        displayName: 'Prix TTC de la formation',
        description: 'En euros.',
        required: true,
    }),
    type: Property.StaticDropdown({
      displayName: 'Type de financement',
      required: true,
      display: 'cards',
      options: {
        options: [
            { label: 'Individuel', value: 'individual' },
            { label: 'OPCO', value: 'opco' },
            { label: 'France Travail', value: 'poleEmploi' },
            { label: 'Entreprise', value: 'company' }
        ],
        disabled: false,
      },
    }),
    info: Property.MarkDown({
      value: 'Ces champs sont requis uniquement pour un financement France Travail.',
      variant: MarkdownVariant.INFO,
    }),
    poleEmploiId: Property.ShortText({
      displayName: 'Identifiant France Travail',
      required: false,
    }),
    poleEmploiRegionCode: Property.StaticDropdown({
      displayName: 'Région France Travail',
      required: false,
      options: {
        options: [
            { label: '024 - Alpes', value: '024' },
            { label: '034 - Alpes Provence', value: '034' },
            { label: '017 - Alsace', value: '017' },
            { label: '001 - Aquitaine', value: '001' },
            { label: '044 - Auvergne', value: '044' },
            { label: '040 - Basse Normandie', value: '040' },
            { label: '050 - Bourgogne', value: '050' },
            { label: '027 - Bretagne', value: '027' },
            { label: '035 - Centre', value: '035' },
            { label: '051 - Champagne-Ardenne', value: '051' },
            { label: '065 - Corse', value: '065' },
            { label: "032 - Côte d'Azur", value: '032' },
            { label: '061 - Est Francilien', value: '061' },
            { label: '020 - Franche-Comté', value: '020' },
            { label: '066 - Guadeloupe', value: '066' },
            { label: '069 - Guyane', value: '069' },
            { label: '041 - Haute Normandie', value: '041' },
            { label: '068 - La Réunion', value: '068' },
            { label: '046 - Languedoc Roussillon', value: '046' },
            { label: '012 - Limousin', value: '012' },
            { label: '063 - Lorraine', value: '063' },
            { label: '067 - Martinique', value: '067' },
            { label: '071 - Mayotte', value: '071' },
            { label: '048 - Midi-Pyrénées', value: '048' },
            { label: '057 - Ouest Francilien', value: '057' },
            { label: '056 - Paris', value: '056' },
            { label: '026 - Pas de Calais', value: '026' },
            { label: '013 - Pays de la Loire', value: '013' },
            { label: '049 - Pays du Nord', value: '049' },
            { label: '025 - Picardie', value: '025' },
            { label: '039 - Poitou-Charentes', value: '039' },
            { label: '070 - Saint Pierre et Miquelon', value: '070' },
            { label: '016 - Sud Est Francilien', value: '016' },
            { label: '031 - Vallées Rhône-Loire', value: '031' }
        ],
        disabled: false,
      },
    }),
    poleEmploiDevis: Property.ShortText({
        displayName: 'N° de devis France Travail',
        required: false,
    }),
    inPartnershipWith: Property.ShortText({
        displayName: 'SIRET du partenaire',
        description: "SIRET à 14 chiffres de l'organisme partenaire.",
        placeholder: '12345678900012',
        required: false,
    })
  },
  propertyGroups: [
    { key: 'training', display: 'section', label: 'Formation', icon: 'users', props: ['sessionId', 'attendeeId', 'totalTTC', 'inPartnershipWith'] },
    { key: 'financing', display: 'section', label: 'Financement', icon: 'tag', props: ['type', 'info', 'poleEmploiId', 'poleEmploiRegionCode', 'poleEmploiDevis'] },
  ],
  async run(context) {
    const message = {
        sessionId: context.propsValue.sessionId ?? null,
        attendeeId: context.propsValue.attendeeId ?? null,
        totalTTC: context.propsValue.totalTTC ?? null,
        type: context.propsValue.type ?? null,
        poleEmploiId: context.propsValue.poleEmploiId ?? null,
        poleEmploiRegionCode: context.propsValue.poleEmploiRegionCode ?? null,
        poleEmploiDevis: context.propsValue.poleEmploiDevis ?? null,
        inPartnershipWith: context.propsValue.inPartnershipWith ?? null
      };
      return (
        await httpClient.sendRequest({
          method: HttpMethod.POST,
          url:
            wedofCommon.baseUrl +'/registrationFolders',
          body: message,
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': context.auth.secret_text,
          },
        })
      ).body;
  },
});
