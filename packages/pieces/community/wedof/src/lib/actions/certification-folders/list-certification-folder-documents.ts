import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const getCertificationFolderDocuments = createAction({
  auth: wedofAuth,
  name: 'getCertificationFolderDocuments',
  classification: 'SEARCH',
  displayName: "Lister les documents d'un dossier de certification",
  description: "Récupère les documents attachés à un dossier de certification.",
  audience: 'both',
  aiMetadata: {
    description:
      "List the documents (files) attached to a single Wedof certification folder, identified by its externalId. Read-only and idempotent; returns the folder's file listing rather than the folder record itself.",
    idempotent: true,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de certification',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
  },
  async run(context) {
    return (
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url:
          wedofCommon.baseUrl +
          '/certificationFolders/' +
          context.propsValue.externalId +
          '/files',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
