import { PieceAuth } from '@activepieces/pieces-framework';
import {
  httpClient,
  HttpError,
  HttpMethod,
} from '@activepieces/pieces-common';

const markdownDescription = `
To get your Personal Access Token:
1. Open [Settings > Security](https://clarifai.com/settings/security) in Clarifai.
2. Create a token and paste it below.
`;

export const clarifaiAuth = PieceAuth.SecretText({
  displayName: 'Personal Access Token',
  description: markdownDescription,
  required: true,
  validate: async ({ auth }) => {
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: 'https://api.clarifai.com/v2/models',
        headers: {
          Authorization: 'Key ' + auth,
        },
      });
      return {
        valid: true,
      };
    } catch (e) {
      const rejected =
        e instanceof HttpError &&
        (e.response.status === 401 || e.response.status === 403);
      return {
        valid: false,
        error: rejected
          ? 'Invalid token. Check it and try again.'
          : "Couldn't reach Clarifai to check the token. Try again.",
      };
    }
  },
});
