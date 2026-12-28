import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const deletePartnership = createAction({
  auth: wedofAuth,
  name: 'deletePartnership',
  classification: 'DESTRUCTIVE',
  displayName: "Supprimer un partenariat",
  description: "Supprime un partenariat, uniquement à l'état « Demande à compléter ».",
  audience: 'both',
  aiMetadata: {
    description:
      "Permanently delete a certification partnership (identified by certification certifInfo and partner SIRET). The API only allows deletion while the partnership is in the 'request to complete' state, so it may fail otherwise. Destructive and not idempotent; use the get action to inspect a partnership and the reset action to revert its state instead.",
    idempotent: false,
  },
  propertyGroups: [
    { key: 'partnership', display: 'section', label: 'Partenariat', icon: 'users', props: ['certifInfo', 'siret'] },
  ],
  props: {
    certifInfo: Property.ShortText({
      displayName: 'N° certifInfo',
      description: 'Identifiant certifInfo de la certification.',
      required: true,
      width: 'half',
    }),
    siret: Property.ShortText({
      displayName: 'SIRET du partenaire',
      description: "SIRET à 14 chiffres de l'organisme partenaire.",
      placeholder: '12345678900012',
      required: true,
      width: 'half',
    }),
  },
  async run(context) {
    return (
      await httpClient.sendRequest({
        method: HttpMethod.DELETE,
        url:
          wedofCommon.baseUrl +
          '/certifications/' +
          context.propsValue.certifInfo +
          '/partners/' +
          context.propsValue.siret,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
