import {
  httpClient,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import {
  createAction,
  DynamicPropsValue,
  Property,
} from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const searchRegistrationFolder = createAction({
  auth: wedofAuth,
  name: 'listRegistrationFolders',
  classification: 'SEARCH',
  displayName: 'Rechercher un ou plusieurs dossiers de formation',
  description: 'Liste les dossiers de formation qui correspondent aux critères choisis.',
  audience: 'both',
  aiMetadata: {
    description:
      'Searches and lists training registration folders across the organization, filtered by free-text query, period, type, lifecycle/billing/control state, certification, tags, and many other criteria, with paging and sorting. Read-only and safe to repeat. Use to find folders matching conditions; to fetch one known folder by its number use the get-folder action instead.',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Recherche',
      description: 'Nom, prénom, n° de dossier ou de certification.',
      required: false,
    }),
    period: wedofCommon.period,
    periodForm: Property.DynamicProperties( {
      auth: wedofAuth,
      displayName: 'Dates de la période',
      required: true,
      refreshers: ['period'],
      props: async ({ period }) => {
        const _period = period as unknown as string;
        const props: DynamicPropsValue = {};
        if (_period === 'custom') {
          props['since'] = Property.DateTime({
            displayName: 'Date de début',
            required: true,
          });
          props['until'] = Property.DateTime({
            displayName: 'Date de fin',
            required: true,
          });
        } else if (
          ['next', 'future', 'tomorrow'].some((v) =>
            _period.toLowerCase().includes(v)
          )
        ) {
          props['filterOnStateDate'] = wedofCommon.filterOnStateDateFuture;
        } else if (_period) {
          props['filterOnStateDate'] = wedofCommon.filterOnStateDate;
        }
        return props;
      },
    }),
    type: wedofCommon.type,
    state: wedofCommon.state,
    billingState: wedofCommon.billingState,
    controlState: { ...wedofCommon.controlState, advanced: true },
    certificationFolderState: {
      ...wedofCommon.certificationFolderState,
      advanced: true,
    },
    proposalCode: Property.ShortText({
      displayName: 'Code de proposition commerciale',
      description: 'Code de la proposition commerciale Wedof associée.',
      required: false,
      advanced: true,
    }),
    siret: Property.ShortText({
      displayName: "SIRET de l'organisme",
      description: 'Vide : votre organisme.',
      required: false,
      advanced: true,
    }),
    certifInfo: Property.ShortText({
      displayName: 'N° certifInfo',
      description: 'Ne garde que les dossiers de cette certification.',
      required: false,
      advanced: true,
    }),
    columnId: Property.ShortText({
      displayName: 'ID de colonne',
      description: "Identifiant d'une colonne d'affichage personnalisée.",
      required: false,
      advanced: true,
    }),
    completionRate: Property.StaticDropdown({
      displayName: "Taux d'assiduité",
      description: "Ne garde que les dossiers dans cette tranche d'assiduité.",
      required: false,
      advanced: true,
      options: {
        options: [
          { label: '0%', value: '0' },
          { label: '< 25%', value: '25<' },
          { label: '25% <> 80%', value: '25<>80' },
          { label: '> 80%', value: '>80' },
          { label: '100%', value: '100' },
        ],
      },
    }),
    daysSinceLastUpdatedCompletionRate: Property.ShortText({
      displayName: "Jours sans mise à jour d'assiduité",
      description:
        "Assiduité inchangée depuis au moins ce nombre de jours.",
      required: false,
      advanced: true,
    }),
    format: Property.StaticDropdown({
      displayName: 'Format de sortie',
      description: 'JSON par défaut. CSV renvoie le fichier en texte brut.',
      required: false,
      defaultValue: 'json',
      options: {
        options: [
          { label: 'JSON', value: 'json' },
          { label: 'CSV', value: 'csv' },
        ],
      },
    }),
    messageState: Property.StaticDropdown({
      displayName: 'État du message',
      description: "Ne garde que les dossiers dont le message est dans cet état d'envoi.",
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Message envoyé', value: 'sent' },
          { label: 'Message non envoyé', value: 'notSent' },
          {
            label: 'Message non envoyé (non autorisé)',
            value: 'notSentUnauthorized',
          },
          {
            label: 'Message non envoyé (conditions renforcées)',
            value: 'notSentEnforcedConditions',
          },
          { label: "Échec de l'envoi", value: 'failed' },
          { label: 'Envoi programmé', value: 'scheduled' },
        ],
      },
    }),
    messageTemplate: Property.ShortText({
      displayName: 'Modèle de message',
      description: "Ne garde que les dossiers ayant un message créé depuis ce modèle.",
      required: false,
      advanced: true,
    }),
    order: Property.StaticDropdown({
      displayName: 'Ordre de tri',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Croissant', value: 'asc' },
          { label: 'Décroissant', value: 'desc' },
        ],
      },
    }),
    organismType: Property.StaticDropdown({
      displayName: "Type d'organisme",
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Moi', value: 'self' },
          { label: 'Partenaires', value: 'partners' },
        ],
      },
    }),
    sort: Property.StaticDropdown({
      displayName: 'Critère de tri',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Prénom', value: 'firstName' },
          { label: 'Nom', value: 'lastName' },
          { label: 'Dernière mise à jour', value: 'lastUpdate' },
          { label: 'ID interne', value: 'id' },
        ],
      },
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Ne garde que les dossiers portant ces tags.',
      required: false,
    }),
    trainingActionId: Property.ShortText({
      displayName: "ID de l'action de formation",
      description: "Ne garde que les dossiers de cette action de formation.",
      required: false,
      advanced: true,
    }),
    trainingId: Property.ShortText({
      displayName: 'ID de la formation',
      description: 'Ne garde que les dossiers de cette formation.',
      required: false,
      advanced: true,
    }),
    sessionId: Property.ShortText({
      displayName: 'ID de la session',
      description: 'Ne garde que les dossiers de cette session.',
      required: false,
      advanced: true,
    }),
    limit: Property.Number({
      displayName: 'Nombre de résultats',
      description: 'Maximum par page.',
      defaultValue: 100,
      required: false,
      width: 'half',
    }),
    page: Property.Number({
      displayName: 'N° de page',
      defaultValue: 1,
      required: false,
      width: 'half',
    }),
  },

  propertyGroups: [
    { key: 'search', display: 'section', label: 'Recherche', icon: 'filter', props: ['query', 'state', 'type', 'billingState', 'tags'] },
    { key: 'period', display: 'section', label: 'Dates', icon: 'calendar', props: ['period', 'periodForm'] },
    { key: 'results', display: 'section', label: 'Tri et résultats', icon: 'sliders', props: ['sort', 'order', 'limit', 'page', 'format'] },
  ],
  async run(context) {
    const props = context.propsValue;
    const params = {
      query: props.query ?? null,
      limit: props.limit ?? null,
      page: props.page ?? null,
      controlState: props.controlState ?? null,
      state: props.state ?? null,
      certificationFolderState: props.certificationFolderState ?? null,
      billingState: props.billingState ?? null,
      type: props.type ?? null,
      period: props.period ?? null,
      proposalCode: props.proposalCode ?? null,
      siret: props.siret ?? null,
      certifInfo: props.certifInfo ?? null,
      columnId: props.columnId ?? null,
      completionRate: props.completionRate ?? null,
      daysSinceLastUpdatedCompletionRate:
        props.daysSinceLastUpdatedCompletionRate ?? null,
      format: props.format ?? null,
      messageState: props.messageState ?? null,
      messageTemplate: props.messageTemplate ?? null,
      order: props.order ?? null,
      organismType: props.organismType ?? null,
      sort: props.sort ?? null,
      tags: props.tags ?? null,
      trainingActionId: props.trainingActionId ?? null,
      trainingId: props.trainingId ?? null,
      sessionId: props.sessionId ?? null,
      since: props.periodForm['since']
        ? dayjs(props.periodForm['since'])
            .startOf('day')
            .format('YYYY-MM-DDTHH:mm:ssZ')
        : null,
      until: props.periodForm['until']
        ? dayjs(props.periodForm['until'])
            .endOf('day')
            .format('YYYY-MM-DDTHH:mm:ssZ')
        : null,
      filterOnStateDate: props.periodForm['filterOnStateDate'] ?? null,
    };
    const queryParams: QueryParams = {};
    Object.keys(params).forEach((value) => {
      const key = value as keyof typeof params;
      if (params[key] != null && params[key] != undefined) {
        queryParams[value] = params[key] as string;
      }
    });
    return (
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        queryParams: queryParams,
        url: wedofCommon.baseUrl + '/registrationFolders',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
