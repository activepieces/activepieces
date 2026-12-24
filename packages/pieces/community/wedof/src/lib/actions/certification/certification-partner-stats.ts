import {
  httpClient,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const listPartnerStats = createAction({
  auth: wedofAuth,
  name: 'listPartnerStats',
  classification: 'SEARCH',
  displayName: 'Lister les statistiques des partenaires',
  description: 'Récupère les statistiques des partenaires d\'une certification.',
  audience: 'both',
  aiMetadata: {
    description:
      'Retrieves statistics for the partners of a given certification (identified by certifInfo), filterable by partnership state, sync state, compliance, and connection issues, with paging and sort order. Read-only and safe to repeat. Use to report on or analyze certification partners rather than to modify them.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'partnerships', display: 'section', label: 'Partenariats', icon: 'users', props: ['certifInfo'] },
    { key: 'filters', display: 'section', label: 'Filtres', icon: 'filter', props: ['state', 'compliance', 'certifierAccessState', 'connectionIssue'] },
    { key: 'results', display: 'section', label: 'Tri et résultats', icon: 'sliders', props: ['sort', 'order', 'limit', 'page', 'format'] },
  ],
  props: {
    certifInfo: Property.ShortText({
      displayName: 'N° certifInfo',
      description: 'Identifiant certifInfo de la certification.',
      required: true,
    }),
    state: Property.StaticDropdown({
      displayName: 'État du partenariat',
      required: false,
      defaultValue: 'all',
      options: {
        options: [
          { label: 'Tous', value: 'all' },
          { label: 'Brouillon', value: 'draft' },
          { label: 'En cours de traitement', value: 'processing' },
          { label: 'Actif', value: 'active' },
          { label: 'Annulé', value: 'aborted' },
          { label: 'Refusé', value: 'refused' },
          { label: 'Révoqué', value: 'revoked' },
          { label: 'Suspendu', value: 'suspended' },
        ],
      },
    }),
    compliance: Property.StaticDropdown({
      displayName: 'Conformité',
      required: false,
      options: {
        options: [
          { label: 'Tous', value: 'all' },
          { label: 'Aucun', value: 'none' },
          { label: 'Conforme', value: 'compliant' },
          { label: 'Partiellement conforme', value: 'partiallyCompliant' },
          { label: 'Non conforme', value: 'nonCompliant' },
          { label: 'En cours', value: 'inProgress' },
        ],
      },
      defaultValue: 'all',
    }),
    certifierAccessState: Property.StaticDropdown({
      displayName: "État d'accès du certificateur",
      required: false,
      options: {
        options: [
          { label: 'En attente', value: 'waiting' },
          { label: 'Accepté', value: 'accepted' },
          { label: 'Refusé', value: 'refused' },
          { label: 'Terminé', value: 'terminated' },
          { label: 'Aucun', value: 'none' },
          { label: 'Tous', value: 'all' },
        ],
      },
      defaultValue: 'all',
    }),
    connectionIssue: Property.StaticDropdown({
      displayName: 'Problème de connexion',
      required: false,
      options: {
        options: [
          { label: 'Oui', value: 'true' },
          { label: 'Non', value: 'false' },
        ],
      },
    }),
    sort: Property.StaticDropdown({
      displayName: 'Critère de tri',
      required: false,
      defaultValue: 'stateLastUpdate',
      width: 'half',
      options: {
        options: [
          { label: "Changement d'état", value: 'stateLastUpdate' },
          { label: 'Nom', value: 'name' },
          { label: 'État', value: 'state' },
        ],
      },
    }),
    order: Property.StaticDropdown({
      displayName: 'Ordre de tri',
      required: false,
      defaultValue: 'desc',
      width: 'half',
      options: {
        options: [
          { label: 'Croissant', value: 'asc' },
          { label: 'Décroissant', value: 'desc' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Nombre de résultats',
      description: 'Maximum par page.',
      required: false,
      defaultValue: 100,
      width: 'half',
    }),
    page: Property.Number({
      displayName: 'N° de page',
      required: false,
      defaultValue: 1,
      width: 'half',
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
  },

  async run(context) {
    const {
      certifInfo,
      certifierAccessState,
      compliance,
      connectionIssue,
      format,
      limit,
      order,
      page,
      sort,
      state,
    } = context.propsValue;

    const queryParams: QueryParams = {};

    if (certifierAccessState) queryParams['certifierAccessState'] = certifierAccessState;
    if (compliance) queryParams['compliance'] = compliance;
    if (connectionIssue) queryParams['connectionIssue'] = connectionIssue;
    if (format) queryParams['format'] = format;
    if (limit !== undefined) queryParams['limit'] = limit.toString();
    if (order) queryParams['order'] = order;
    if (page !== undefined) queryParams['page'] = page.toString();
    if (sort) queryParams['sort'] = sort;
    if (state) queryParams['state'] = state;

    const url = `${wedofCommon.baseUrl}/certifications/${certifInfo}/partners/details`;

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url,
      queryParams,
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': context.auth.secret_text,
      },
    });

    return response.body;
  },
});
