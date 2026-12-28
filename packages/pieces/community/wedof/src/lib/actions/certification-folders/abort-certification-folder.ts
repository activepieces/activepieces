import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const abortCertificationFolder = createAction({
  auth: wedofAuth,
  name: 'abortCertificationFolder',
  classification: 'DESTRUCTIVE',
  displayName: 'Passer à « Abandonné » le dossier de certification',
  description: "Enregistre l'abandon du dossier de certification.",
  audience: 'both',
  aiMetadata: {
    description:
      "Transition a Wedof certification folder into the 'aborted' (abandoned) state, optionally with a comment. Pick this when the candidate withdraws or the certification process is given up; distinct from 'refuse', which rejects an enrollment request. Follows the certification-folder state machine and is not idempotent. Requires the folder's externalId.",
    idempotent: false,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de certification',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    comment: Property.LongText({
      displayName: 'Commentaire',
      description: "Note libre enregistrée avec le changement d'état.",
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
  ],
  async run(context) {
    const message = {
      comment: context.propsValue.comment,
    };
    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/certificationFolders/' +
          context.propsValue.externalId +
          '/abort',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
