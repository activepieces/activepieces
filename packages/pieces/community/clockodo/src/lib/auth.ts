import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { ClockodoClient, ClockodoError, clockodoHeaders } from './common/client';


export const clockodoAuth = PieceAuth.CustomAuth({
  required: true,
  description: `
1. Log in to Clockodo and open **Personal data**.
2. Copy your **API key**.
3. Enter it below with the email you log in with.
4. Add a company name and contact email: Clockodo asks every integration to identify itself with them.
`,
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      required: true,
      description: 'The email you log in to Clockodo with.',
      placeholder: 'jane@example.com',
    }),
    token: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'In Clockodo, under Personal data.',
      required: true,
    }),
    company_name: Property.ShortText({
      displayName: 'Company Name',
      description: 'Your company or app name, sent to Clockodo with each request.',
      required: true,
    }),
    company_email: Property.ShortText({
      displayName: 'Company Email',
      description: 'Contact email. With the name, at most 49 characters together.',
      placeholder: 'it@example.com',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    const identification = clockodoHeaders.identification({ name: auth.company_name, email: auth.company_email });
    if (identification.length > MAX_IDENTIFICATION_LENGTH) {
      return {
        valid: false,
        error: `Company Name and Company Email together must be at most ${MAX_IDENTIFICATION_LENGTH} characters including the separating semicolon (Clockodo limit; letters outside Western European scripts count as several characters).`,
      };
    }
    try {
      await new ClockodoClient({
        email: auth.email,
        token: auth.token,
        clientName: auth.company_name,
        clientEmail: auth.company_email,
      }).getCurrentUser();
      return { valid: true };
    } catch (error) {
      if (error instanceof ClockodoError && error.httpStatus === 401) {
        return { valid: false, error: 'Invalid Clockodo email or API key.' };
      }
      if (error instanceof ClockodoError && error.httpStatus === 403) {
        return { valid: false, error: `Clockodo refused access for this API user: ${error.message}` };
      }
      const reason = error instanceof Error ? error.message : String(error);
      return { valid: false, error: `Could not verify the Clockodo connection: ${reason}` };
    }
  },
});

const MAX_IDENTIFICATION_LENGTH = 50;
