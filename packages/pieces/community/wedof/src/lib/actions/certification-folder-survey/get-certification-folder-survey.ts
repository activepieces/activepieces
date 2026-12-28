import { HttpMethod, httpClient } from '@activepieces/pieces-common';
  import { wedofAuth } from '../../auth';
  import {
    createAction,
    Property,
  } from '@activepieces/pieces-framework';
  import { wedofCommon } from '../../common/wedof';
  
  export const getCertificationFolderSurvey = createAction({
    auth: wedofAuth,
    name: 'getCertificationFolderSurvey',
    classification: 'READ',
    displayName: 'Récupérer une enquête',
    description: "Récupère l'enquête d'insertion d'un dossier de certification.",
    audience: 'both',
    aiMetadata: {
      description:
        'Retrieves the survey associated with a single certification folder, identified by the certification folder number (externalId). Read-only and safe to repeat. Use when you know the folder; to list surveys by criteria use the list-surveys action instead.',
      idempotent: true,
    },
    props: {
      certificationFolderExternalId: Property.ShortText({
        displayName: 'N° du dossier de certification',
        description: "Numéro externalId du dossier, souvent repris d'une étape précédente.",
        required: true,
      }),
    },
  
    async run(context) {
      return (
        await httpClient.sendRequest({
          method: HttpMethod.GET,
          url: wedofCommon.baseUrl + '/surveys/'+ context.propsValue.certificationFolderExternalId,
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': context.auth.secret_text,
          },
        })
      ).body;
    },
  });