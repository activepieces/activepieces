import { wedofAuth } from '../auth';
import { Property, createAction } from '@activepieces/pieces-framework';

export const addExecutionTag = createAction({
  auth: wedofAuth,
  name: 'addExecutionTag',
  classification: 'READ',
  displayName: "Associer l'exécution à Wedof",
  description:
    "Associe cette exécution à un ou plusieurs dossiers de formation ou de certification dans Wedof.",
  audience: 'both',
  aiMetadata: {
    description:
      'Tags the current workflow run with one or more Wedof folder numbers (training or certification), linking this execution to those folders in Wedof. Idempotent: re-adding the same folder numbers does not create duplicates. This makes no external API call; it only attaches run metadata.',
    idempotent: true,
  },
  errorHandlingOptions: {
    continueOnFailure: {
      hide: true,
    },
    retryOnFailure: {
      hide: true,
    },
  },
  props: {
    externalId: Property.Array({
      displayName: 'Numéros de dossier',
      description: 'Associe cette exécution à ces dossiers dans Wedof.',
      required: true,
      defaultValue: [],
    }),
  },
  async run(context) {
    for (const id of context.propsValue.externalId as string[]) {
      await context.tags.add({ name: id });
    }
    return {
      success: true,
      tagsAjoutes: context.propsValue.externalId,
    };
  },
});
