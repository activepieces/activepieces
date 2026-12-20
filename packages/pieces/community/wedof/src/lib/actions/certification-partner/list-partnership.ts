import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const listPartnerships = createAction({
  auth: wedofAuth,
  name: 'listPartnerships',
  classification: 'SEARCH',
  displayName: "Lister les partenariats",
  description: "Récupère les partenariats d'une certification.",
  audience: 'both',
  aiMetadata: {
    description:
      "List the training-organization partnerships of a Wedof certification, with filters for certifier SIRET, access state, compliance, connection issues, free-text query, plus sorting and pagination. Pick this to discover partners or find a partnership's SIRET for a certification. Read-only and idempotent. Requires the certification's certifInfo.",
    idempotent: true,
  },
  propertyGroups: [
    { key: 'partnerships', display: 'section', label: 'Partenariats', icon: 'users', props: ['certifInfo', 'query', 'certifier'] },
    { key: 'filters', display: 'section', label: 'Filtres', icon: 'filter', props: ['state', 'compliance', 'certifierAccessState', 'connectionIssue'] },
    { key: 'results', display: 'section', label: 'Tri et résultats', icon: 'sliders', props: ['sort', 'order', 'limit', 'page'] },
  ],
  props: {
    certifInfo: Property.ShortText({
      displayName: 'N° certifInfo',
      description: 'Identifiant certifInfo de la certification.',
      required: true,
    }),
    query: Property.ShortText({
      displayName: 'Recherche',
      required: false,
    }),
    certifier: Property.ShortText({
      displayName: 'SIRET du certificateur',
      required: false,
    }),
    state: Property.StaticDropdown({
      displayName: 'État',
      required: false,
      defaultValue: 'all',
      options: {
        options: [
          { label: 'Demande en traitement', value: 'processing' },
          { label: 'Partenariat actif', value: 'active' },
          { label: 'Demande abandonnée', value: 'aborted' },
          { label: 'Demande refusée', value: 'refused' },
          { label: 'Partenariat suspendu', value: 'suspended' },
          { label: 'Partenariat révoqué', value: 'revoked' },
          { label: 'Tous', value: 'all' },
        ],
      },
    }),
    compliance: Property.StaticDropdown({
      displayName: 'Conformité',
      required: false,
      options: {
        options: [
          { label: 'Tous', value: 'all' },
          { label: 'Conforme', value: 'compliant' },
          { label: 'Partiellement conforme', value: 'partiallyCompliant' },
          { label: 'Non conforme', value: 'nonCompliant' },
          { label: 'En cours', value: 'inProgress' },
        ],
      },
    }),
    certifierAccessState: Property.StaticDropdown({
      displayName: "État d'accès du certificateur",
      required: false,
      options: {
        options: [
          { label: 'Tous', value: 'all' },
          { label: 'En attente', value: 'waiting' },
          { label: 'Accepté', value: 'accepted' },
          { label: 'Refusé', value: 'refused' },
          { label: 'Terminé', value: 'terminated' },
          { label: 'Aucun', value: 'none' },
        ],
      },
    }),
    connectionIssue: Property.Checkbox({
      displayName: 'Problème de connexion',
      required: false,
    }),
    sort: Property.StaticDropdown({
      displayName: 'Critère de tri',
      required: false,
      defaultValue: 'name',
      width: 'half',
      options: {
        options: [
          { label: "Nom de l'organisme", value: 'name' },
          { label: 'État', value: 'state' },
        ],
      },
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
    limit: Property.Number({
      displayName: 'Nombre de résultats',
      defaultValue: 100,
      description: 'Maximum par page.',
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
  async run(context) {
    const queryParams = new URLSearchParams();

    for (const [key, value] of Object.entries(context.propsValue)) {
      if (value !== undefined && value !== null) {
        queryParams.append(key, String(value));
      }
    }

    return (
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: wedofCommon.baseUrl +'/certifications/'+ context.propsValue.certifInfo +`/partners?${queryParams.toString()}`,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
