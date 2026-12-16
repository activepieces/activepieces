import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const getRegistrationFolderDocuments = createAction({
  auth: wedofAuth,
  name: 'getRegistrationFolderDocuments',
  classification: 'SEARCH',
  displayName: "Lister les documents d'un dossier de formation",
  description: "Récupère la liste des documents d'un dossier de formation.",
  audience: 'both',
  aiMetadata: {
    description:
      "Lists all documents/files attached to a single Wedof training registration folder, identified by its folder ID. Read-only and safe to repeat. Use to enumerate the documents on one specific folder; this is not a folder search and does not return document contents.",
    idempotent: true,
  },
  props: {
    Id: Property.ShortText({
      displayName: 'N° du dossier de formation',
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
          '/registrationFolders/' +
          context.propsValue.Id +'/files',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
