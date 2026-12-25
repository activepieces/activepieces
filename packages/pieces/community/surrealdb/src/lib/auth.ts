import { HttpError } from '@activepieces/pieces-common';
import { AppConnectionType, PieceAuth, Property } from '@activepieces/pieces-framework';
import { surrealdbApi } from './common/api';
import { surrealdbUtils } from './common/utils';

export const surrealdbAuth = PieceAuth.CustomAuth({
  props: {
    url: Property.ShortText({
      displayName: 'Connection URL',
      required: true,
      description: 'Connection string, e.g. http://1.2.3.5:8000.',
    }),
    database: Property.ShortText({
      displayName: 'Database',
      description:
        'A string indicating the name of the database to connect to.',
      required: true,
    }),
    namespace: Property.ShortText({
      displayName: 'Namespace',
      required: true,
      description:
        'As string indicating the namespace of the database to connect to.',
    }),
    username: Property.ShortText({
      displayName: 'Username',
      required: true,
      description:
        'As string indicating the username of the database to connect to.',
    }),
    password: PieceAuth.SecretText({
      displayName: 'Password',
      required: true,
      description:
        'As string indicating the password of the database to connect to.',
    }),
  },
  required: true,
  validate: async ({ auth }) => {
    try {
      const statements = await surrealdbApi.query({
        auth: { type: AppConnectionType.CUSTOM_AUTH, props: auth },
        sql: 'INFO for db',
      });
      surrealdbUtils.lastStatementResult({ statements });
    } catch (e) {
      return {
        valid: false,
        error: e instanceof Error && !(e instanceof HttpError) ? e.message : JSON.stringify(e),
      };
    }
    return {
      valid: true,
    };
  },
});
