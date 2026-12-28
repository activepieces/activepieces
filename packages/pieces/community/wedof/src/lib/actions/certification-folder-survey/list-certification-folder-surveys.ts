import { HttpMethod, QueryParams, httpClient } from '@activepieces/pieces-common';
  import { wedofAuth } from '../../auth';
  import {
    createAction,
    Property,
  } from '@activepieces/pieces-framework';
  import { wedofCommon } from '../../common/wedof';
  
  export const listCertificationFolderSurveys = createAction({
    auth: wedofAuth,
    name: 'listCertificationFolderSurveys',
    classification: 'SEARCH',
    displayName: 'Lister les enquêtes',
    description: "Récupère les enquêtes de votre organisme, avec filtres et tri.",
    audience: 'both',
    aiMetadata: {
      description:
        "Lists the certification surveys belonging to the connected user's organization, filterable by certification (certifInfo) and survey state, with paging and sort order. Read-only and safe to repeat. Use to find surveys by criteria; to fetch the survey of one known certification folder use the get-survey action instead.",
      idempotent: true,
    },
    props: {
      certifInfo: Property.ShortText({
        displayName: 'N° certifInfo',
        description: 'Ne garde que les enquêtes de cette certification.',
        required: false,
      }),
      limit: Property.ShortText({
        displayName: 'Nombre de résultats',
        description: 'Maximum par page.',
        required: false,
        width: 'half',
      }),
      order: Property.StaticDropdown({
        displayName: 'Ordre de tri',
        required: false,
        options: {
          options: [
            {
              value: 'asc',
              label: 'Croissant',
            },
            {
              value: 'desc',
              label: 'Décroissant',
            },
          ],
          disabled: false,
        },
      }),
      page: Property.Number({
        displayName: 'N° de page',
        defaultValue: 1,
        required: false,
        width: 'half',
      }),
      state: Property.StaticDropdown({
        displayName: 'État',
        description: 'Ne garde que les enquêtes à cet état.',
        required: false,
        options: {
          options: [
            {
              value: 'all',
              label: 'Tous',
            },
            {
              value: 'created',
              label: 'Créé',
            },
            {
              value: 'beforeCertificationSuccess',
              label: 'Avant la réussite de la certification',
            },
            {
              value: 'afterSixMonthsCertificationSuccess',
              label: 'Six mois après la réussite de la certification',
            },
            {
              value: 'finished',
              label: 'Terminé',
            },
          ],
          disabled: false,
        },
      }),
    },
  
    propertyGroups: [
      { key: 'filters', display: 'section', label: 'Filtres', icon: 'filter', props: ['certifInfo', 'state'] },
      { key: 'results', display: 'section', label: 'Tri et résultats', icon: 'sliders', props: ['order', 'limit', 'page'] },
    ],
    async run(context) {
      const params = {
        certifInfo: context.propsValue.certifInfo ?? null,
        limit: context.propsValue.limit ?? null,
        page: context.propsValue.page ?? null,
        state: context.propsValue.state ?? null,
        order:context.propsValue.order ?? null,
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
          url: wedofCommon.baseUrl + '/surveys',
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': context.auth.secret_text,
          },
        })
      ).body;
    },
  });