import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const createCertificationFolder = createAction({
  auth: wedofAuth,
  name: 'createCertificationFolder',
  classification: 'WRITE',
  displayName: 'Créer un dossier de certification hors CPF',
  description: 'Crée un dossier de certification pour un apprenant, hors CPF.',
  audience: 'both',
  aiMetadata: {
    description:
      "Create a new non-CPF Wedof certification folder linking an attendee to a certification, with funding type, registration initiative, access modality, tags, and custom metadata. Pick this to register a candidate for a certification outside the CPF channel. Each call creates a distinct folder, so it is not idempotent. Requires the certification's certifInfo and the attendee's id.",
    idempotent: false,
  },
  props: {
    certifInfo: Property.ShortText({
      displayName: 'N° certifInfo',
      description: 'Identifiant certifInfo de la certification.',
      required: true,
      width: 'half',
    }),
    attendeeId: Property.ShortText({
      displayName: "ID de l'apprenant",
      required: true,
      width: 'half',
    }),
    optionName: Property.ShortText({
        displayName: 'Option',
        description: 'Si la certification propose des options.',
        required: false,
    }),
    enrollmentDate : Property.DateTime({
            displayName: "Date d'inscription",
            required: false,
          }),
    dataProvider: Property.StaticDropdown({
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
    type: Property.StaticDropdown({
      displayName: "Dossier à l'initiative de",
      description: "Initiative à laquelle l'inscription a été réalisée.",
      required: false,
      options: {
        options: [
            { label: 'Certifié(e)', value: 'CERTIFIE' },
            { label: 'Organisme de formation', value: 'OF' },
            { label: 'France Travail', value: 'POLE_EMPLOI' },
            { label: 'Employeur', value: 'EMPLOYEUR' },
            { label: 'Autre', value: 'AUTRE' }
        ],
        disabled: false,
      },
    }),
    accesModality: Property.StaticDropdown({
      displayName: "Modalité d'accès",
      description: "Si la modalité est VAE, choisissez aussi la modalité VAE.",
      required: false,
      options: {
        options: [
            { label: 'Formation initiale hors apprentissage', value: 'FORMATION_INITIALE_HORS_APPRENTISSAGE' },
            { label: 'Formation initiale apprentissage', value: 'FORMATION_INITIALE_APPRENTISSAGE' },
            { label: 'Formation continue hors contrat de professionnalisation', value: 'FORMATION_CONTINUE_HORS_CONTRAT_DE_PROFESSIONNALISATION' },
            { label: 'Formation continue contrat de professionnalisation', value: 'FORMATION_CONTINUE_CONTRAT_DE_PROFESSIONNALISATION' },
            { label: 'VAE', value: 'VAE' },
            { label: 'Équivalence (diplôme étranger)', value: 'EQUIVALENCE_(DIPLOME_ETRANGER)' },
            { label: 'Candidat libre', value: 'CANDIDAT_LIBRE' },
        ],
        disabled: false,
      },
    }),
    accesModalityVae: Property.StaticDropdown({
      displayName: 'Modalité VAE',
      description: "Si la modalité d'accès est VAE.",
      required: false,
      options: {
        options: [
            { label: 'Congés VAE', value: 'CONGES_VAE' },
            { label: 'VAE classique', value: 'VAE_CLASSIQUE' }
        ],
        disabled: false,
      },
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Réservés au certificateur.',
      required: false,
    }),
    metadata: Property.Array({
      displayName: 'Données personnalisées',
      description: 'Paires clé - valeur, réservées au certificateur.',
      required: false,
    })
  },
  propertyGroups: [
    { key: 'certification', display: 'section', label: 'Certification', icon: 'file', props: ['certifInfo', 'attendeeId'] },
    { key: 'funding', display: 'section', label: 'Financement', icon: 'tag', props: ['dataProvider', 'type'] },
    { key: 'enrollment', display: 'section', label: 'Inscription', icon: 'calendar', props: ['optionName', 'enrollmentDate'] },
    { key: 'access', display: 'section', label: "Modalité d'accès", icon: 'sliders', props: ['accesModality', 'accesModalityVae'] },
    { key: 'data', display: 'section', label: 'Données', icon: 'tag', props: ['tags', 'metadata'] },
  ],
  async run(context) {
    const message = {
        certifInfo: context.propsValue.certifInfo ?? null,
        attendeeId: context.propsValue.attendeeId ?? null,
        optionName: context.propsValue.optionName ?? null,
        enrollmentDate: context.propsValue.enrollmentDate
        ? dayjs(context.propsValue.enrollmentDate).format('YYYY-MM-DD')
        : null,
        dataProvider: context.propsValue.dataProvider ?? null,
        type: context.propsValue.type ?? null,
        accesModality: context.propsValue.accesModality ?? null,
        accesModalityVae: context.propsValue.accesModalityVae ?? null,
        tags: context.propsValue.tags ?? [],
        metadata: context.propsValue.metadata ?? []
      };
      return (
        await httpClient.sendRequest({
          method: HttpMethod.POST,
          url:
            wedofCommon.baseUrl +'/certificationFolders',
          body: message,
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': context.auth.secret_text,
          },
        })
      ).body;
  },
});
