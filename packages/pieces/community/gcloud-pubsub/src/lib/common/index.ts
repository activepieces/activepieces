import { DropdownState, tryCatch } from '@activepieces/pieces-framework';
import { JWT } from 'google-auth-library';

export const common = {
  getClient(authJson: string) {
    const email = common.getEmail(authJson);
    const privateKey = common.getPrivateKey(authJson);

    const gaxios = new JWT({
      email,
      key: privateKey.replace(/\\n/g, '\n'),
      scopes: ['https://www.googleapis.com/auth/pubsub'],
    });
    return gaxios;
  },

  getProjectId(json: string) {
    return JSON.parse(json).project_id;
  },
  getPrivateKey(json: string) {
    return JSON.parse(json).private_key;
  },
  getEmail(json: string) {
    return JSON.parse(json).client_email;
  },
  async getTopics(json: string): Promise<DropdownState<string>> {
    const { data: topicNames, error } = await tryCatch(() =>
      listTopicNames({ json })
    );

    if (error) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Failed to load topics. Check your connection.',
      };
    }

    if (topicNames.length === 0) {
      return {
        disabled: false,
        options: [],
        placeholder: 'No topics found. Create one in Google Cloud first.',
      };
    }

    return {
      disabled: false,
      options: topicNames.map((name) => ({
        label: `${name.split('topics/')[1]}`,
        value: name,
      })),
    };
  },
};

async function listTopicNames({ json }: { json: string }): Promise<string[]> {
  const client = common.getClient(json);
  const projectId = common.getProjectId(json);
  const baseUrl = `https://pubsub.googleapis.com/v1/projects/${projectId}/topics?pageSize=1000`;

  const collected: string[] = [];
  let pageToken: string | undefined = undefined;
  do {
    const response: { data: ITopicsInfo } = await client.request<ITopicsInfo>({
      url:
        pageToken === undefined
          ? baseUrl
          : `${baseUrl}&pageToken=${encodeURIComponent(pageToken)}`,
      method: 'GET',
    });
    collected.push(...(response.data.topics ?? []).map((topic) => topic.name));
    pageToken = response.data.nextPageToken;
  } while (pageToken);

  return collected;
}

export interface IAuth {
  email: string;
  privateKey: string;
  projectId: string;
}

export interface ITopicsInfo {
  topics?: { name: string }[];
  nextPageToken?: string;
}
