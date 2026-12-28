import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const billRegistrationFolder = createAction({
  auth: wedofAuth,
  name: 'billRegistrationFolder',
  classification: 'WRITE',
  displayName: 'Facturer le dossier de formation',
  description:
    'Associe le dossier à un n° de facture et transmet la facturation au financeur (EDOF par exemple).',
  audience: 'both',
  aiMetadata: {
    description:
      "Associates an invoice number with a training registration folder and transmits the billing details to the funder (e.g. EDOF), optionally forcing a VAT rate. Not idempotent: it triggers a billing transmission and should be called once per folder. VAT is computed from the folder unless explicitly overridden.",
    idempotent: false,
  },
  props: {
    externalId: Property.ShortText({
      displayName: 'N° du dossier de formation',
      description:
        "Numéro externalId du dossier, souvent repris d'une étape précédente.",
      required: true,
    }),
    billNumber: Property.ShortText({
      displayName: 'N° de facture',
      required: true,
      width: 'half',
    }),
    vatRate: Property.Number({
      displayName: 'Taux de TVA',
      description: 'En %. Vide : calculé à partir du dossier.',
      required: false,
      width: 'half',
    }),
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['externalId'] },
    { key: 'invoice', display: 'section', label: 'Facture', icon: 'file', props: ['billNumber', 'vatRate'] },
  ],
  async run(context) {
    const message = {
      billNumber: context.propsValue.billNumber,
      vatRate: context.propsValue.vatRate,
    };

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url:
          wedofCommon.baseUrl +
          '/registrationFolders/' +
          context.propsValue.externalId +
          '/billing',
        body: message,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
