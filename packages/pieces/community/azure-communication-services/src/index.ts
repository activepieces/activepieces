import { createPiece, PieceAuth } from '@activepieces/pieces-framework';
import { sendEmail } from './lib/actions/send-email';
import { PieceCategory } from '@activepieces/pieces-framework';

export const azureCommunicationServiceAuth = PieceAuth.SecretText({
  displayName: 'Connection String',
  description: `To get your connection string:
1. Open your Communication Services resource in the [Azure portal](https://portal.azure.com).
2. Go to **Settings > Keys**.
3. Copy the **Connection string** of the primary key.

To send email, the resource also needs a connected email domain. Microsoft retires this email service on September 30, 2028, and resources created since October 23, 2026 may not be able to send email.`,
  required: true,
});

export const azureCommunicationServices = createPiece({
  displayName: 'Azure Communication Services',
  description: 'Communication services from Microsoft Azure',
  auth: azureCommunicationServiceAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl:
    'https://cdn.activepieces.com/pieces/azure-communication-services.png',
  categories: [PieceCategory.COMMUNICATION, PieceCategory.MARKETING],
  authors: ['matthieu-lombard', 'Talaljaber'],
  actions: [sendEmail],
  triggers: [],
});
