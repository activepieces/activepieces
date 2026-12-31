import { PieceAuth } from "@activepieces/pieces-framework";

export const chartlyAuth = PieceAuth.SecretText({
    displayName: 'API Key',
    required: true,
    description: `
To get your API key:
1. Go to [chartly.dev](https://chartly.dev) and sign up or log in.
2. Open your dashboard and create an API key.
3. Copy the key and paste it below.

Trial keys start with \`trial_\` and expire after 30 days.`,
    validate: async ({ auth }) => {
        try {
            const response = await fetch('https://api.chartly.dev/v1/chart', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Api-Key': auth,
                },
                body: JSON.stringify({}),
            });

            if (response.status === 401) {
                return {
                    valid: false,
                    error: 'Invalid or expired API key.',
                };
            }

            if (response.status === 403) {
                return {
                    valid: false,
                    error: 'Chartly refused this key. Check your account status.',
                };
            }

            if (response.status >= 500) {
                return {
                    valid: false,
                    error: 'Chartly is unavailable right now. Try again later.',
                };
            }

            return {
                valid: true,
            };
        } catch (error) {
            return {
                valid: false,
                error: `Connection error: ${(error as Error).message}`,
            };
        }
    },
});
