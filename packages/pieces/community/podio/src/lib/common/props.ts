import { DropdownState, InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { podioAuth } from '../auth';
import { podioApi } from './api';
import { podioClient } from './client';
import type { PodioApp, PodioAppField, PodioFile, PodioOrg, PodioSpace, PodioStatusData, PodioStream, PodioStreamObject, PodioTask } from './types';

function orgId<R extends boolean>({ required, displayName = 'Organization', description }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect Podio first' });
      }

      try {
        const orgs = await podioClient.request<PodioOrg[]>({
          auth,
          method: HttpMethod.GET,
          path: '/org/',
        });

        if (!orgs || orgs.length === 0) {
          return {
            options: [],
            placeholder: 'No organizations found',
          };
        }

        return {
          options: orgs.map((org) => ({
            label: org.name,
            value: org.org_id,
          })),
        };
      } catch (error) {
        return disabledOptions({ placeholder: 'Could not load organizations' });
      }
    },
  });
}

function spaceId<R extends boolean>({ required, displayName = 'Workspace', description }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: ['orgId'],
    options: async ({ auth, orgId }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect Podio first' });
      }

      if (!orgId) {
        return disabledOptions({ placeholder: 'Select an organization first' });
      }

      try {
        const spaces = await podioClient.request<PodioSpace[]>({
          auth,
          method: HttpMethod.GET,
          path: `/org/${orgId}/space/`,
        });

        if (!spaces || spaces.length === 0) {
          return {
            options: [],
            placeholder: 'No workspaces found',
          };
        }

        return {
          options: spaces.map((space) => ({
            label: `${space.name}${space.org ? ` (${space.org.name})` : ''}`,
            value: space.space_id,
          })),
        };
      } catch (error) {
        return disabledOptions({ placeholder: 'Could not load workspaces' });
      }
    },
  });
}

function appId<R extends boolean>({ required, displayName = 'App', description }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: ['spaceId'],
    options: async ({ auth, spaceId }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect Podio first' });
      }

      try {
        let path = '/app/';
        if (spaceId) {
          path = `/app/space/${spaceId}/`;
        }

        const apps = await podioClient.request<PodioApp[]>({
          auth,
          method: HttpMethod.GET,
          path,
        });

        if (!apps || apps.length === 0) {
          return {
            options: [],
            placeholder: spaceId ? 'No apps in this workspace' : 'No apps found',
          };
        }

        return {
          options: apps.map((app) => ({
            label: appLabel({ app }),
            value: app.app_id,
          })),
        };
      } catch (error) {
        return disabledOptions({ placeholder: 'Could not load apps' });
      }
    },
  });
}

function itemId<R extends boolean>({ required, displayName = 'Item', description = 'Shows up to 50 items. For another one, map its item ID.' }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: ['appId'],
    options: async ({ auth, appId }) => {
      if (!auth || !appId) {
        return disabledOptions({ placeholder: !auth ? 'Connect Podio first' : 'Select an app first' });
      }

      try {
        const response = await podioApi.filterItems({ auth, appId, body: { limit: 50 } });

        if (!response.items || response.items.length === 0) {
          return {
            options: [],
            placeholder: 'No items found in this app',
          };
        }

        return {
          options: response.items.map((item) => ({
            label: `${item.title || `Item ${item.item_id}`}`,
            value: item.item_id,
          })),
        };
      } catch (error) {
        return disabledOptions({ placeholder: 'Could not load items' });
      }
    },
  });
}

function refType<R extends boolean>({ required, displayName = 'Attach To', description }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async () => {
      return {
        options: [
          { label: 'Item', value: 'item' },
          { label: 'Task', value: 'task' },
          { label: 'Status Update', value: 'status' },
          { label: 'App', value: 'app' },
          { label: 'Workspace', value: 'space' },
        ],
      };
    },
  });
}

function refId<R extends boolean>({ required, displayName = 'Object', description = 'Up to 30 items, tasks or statuses. For another one, map its ID.' }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: ['refType', 'appId', 'spaceId', 'orgId'],
    options: async ({ auth, refType, appId, spaceId, orgId }) => {
      if (!auth || !refType) {
        return disabledOptions({ placeholder: !auth ? 'Connect Podio first' : 'Choose what to attach to first' });
      }

      try {
        let endpoint = '';

        switch (refType) {
          case 'item': {
            if (!appId) {
              return disabledOptions({ placeholder: 'Select an app first' });
            }
            const itemResponse = await podioApi.filterItems({ auth, appId, body: { limit: 30 } });
            return {
              options: itemResponse.items?.map((item) => ({
                label: item.title || `Item ${item.item_id}`,
                value: item.item_id,
              })) || [],
            };
          }

          case 'task': {
            const taskQuery: Record<string, string> = { limit: '30' };

            if (spaceId) {
              taskQuery['space'] = String(spaceId);
            } else {
              const userInfo = await podioApi.getUserStatus({ auth });
              const userId = userInfo?.user?.user_id;

              if (!userId) {
                return disabledOptions({ placeholder: 'Could not load tasks' });
              }

              taskQuery['responsible'] = String(userId);
            }

            const taskResponse = await podioClient.request<PodioTask[]>({
              auth,
              method: HttpMethod.GET,
              path: '/task/',
              query: taskQuery,
            });

            return {
              options: taskResponse?.map((task) => ({
                label: task.text || `Task ${task.task_id}`,
                value: task.task_id,
              })) || [],
            };
          }

          case 'status':
            if (!spaceId) {
              return disabledOptions({ placeholder: 'Select a workspace first' });
            }

            try {
              const statusResponse = await podioClient.request<PodioStream>({
                auth,
                method: HttpMethod.GET,
                path: `/stream/space/${spaceId}/`,
                query: {
                  limit: '50',
                  type: 'status'
                },
              });

              if (statusResponse?.items) {
                return {
                  options: statusResponse.items
                    .filter((item): item is PodioStreamObject & { data: PodioStatusData } => item.type === 'status' && !!item.data)
                    .map((item) => ({
                      label: (item.data.value || item.data.text || '').substring(0, 60) + ((item.data.value?.length ?? 0) > 60 ? '...' : '') || `Status ${item.data.status_id}`,
                      value: item.data.status_id,
                    }))
                    .slice(0, 30),
                };
              }

              return {
                options: [],
                placeholder: 'No status updates found',
              };
            } catch (error) {
              return {
                options: [],
                placeholder: 'Could not load status updates',
              };
            }

          case 'app':
            if (spaceId) {
              endpoint = `/app/space/${spaceId}/`;
            } else {
              endpoint = '/app/';
            }

            try {
              const appResponse = await podioClient.request<PodioApp[]>({
                auth,
                method: HttpMethod.GET,
                path: endpoint,
              });

              return {
                options: appResponse?.map((app) => ({
                  label: appLabel({ app }),
                  value: app.app_id,
                })) || [],
              };
            } catch (error) {
              return {
                options: [],
                placeholder: 'Could not load apps',
              };
            }

          case 'space': {
            if (!orgId) {
              return disabledOptions({ placeholder: 'Select an organization first' });
            }

            const spaceResponse = await podioClient.request<PodioSpace[]>({
              auth,
              method: HttpMethod.GET,
              path: `/org/${orgId}/space/`,
            });

            return {
              options: spaceResponse?.map((space) => ({
                label: space.name,
                value: space.space_id,
              })) || [],
            };
          }

          case 'comment':
            return disabledOptions({ placeholder: 'Map a comment ID instead' });

          default:
            return {
              options: [],
              placeholder: 'Unknown reference type',
            };
        }
      } catch (error) {
        return disabledOptions({ placeholder: `Could not load ${REF_TYPE_PLURALS[String(refType)] ?? 'objects'}` });
      }
    },
  });
}

function fileId<R extends boolean>({ required, displayName = 'File', description = 'Shows the 50 newest files. For another one, map its ID.' }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: ['spaceId'],
    options: async ({ auth, spaceId }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect Podio first' });
      }

      if (!spaceId) {
        return disabledOptions({ placeholder: 'Select a workspace first' });
      }

      try {
        const files = await podioClient.request<PodioFile[]>({
          auth,
          method: HttpMethod.GET,
          path: `/file/space/${spaceId}/`,
          query: {
            limit: '50',
            sort_by: 'created_on',
            sort_desc: 'true'
          }
        });

        if (!files || files.length === 0) {
          return {
            options: [],
            placeholder: 'No files in this workspace',
          };
        }

        return {
          options: files.map((file) => {
            let label = file.name || `File ${file.file_id}`;

            if (file.size) {
              const sizeInKB = Math.round(file.size / 1024);
              const sizeText = sizeInKB > 1024
                ? `${Math.round(sizeInKB / 1024)}MB`
                : `${sizeInKB}KB`;
              label += ` (${sizeText})`;
            }

            if (file.mimetype) {
              const fileType = file.mimetype.split('/')[0];
              const icon = FILE_TYPE_ICONS[fileType] || '📄';
              label = `${icon} ${label}`;
            }

            if (file.context?.title) {
              label += ` → ${file.context.title}`;
            }

            return {
              label,
              value: file.file_id,
            };
          }),
        };
      } catch (error) {
        return disabledOptions({ placeholder: 'Could not load files' });
      }
    },
  });
}

function taskId<R extends boolean>({ required, displayName = 'Task', description = 'Shows up to 100 tasks assigned to you. For another one, map its ID.' }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect Podio first' });
      }

      try {
        const userInfo = await podioApi.getUserStatus({ auth });

        const userId = userInfo?.user?.user_id;

        if (!userId) {
          return disabledOptions({ placeholder: 'Could not load tasks' });
        }

        const tasks = await podioClient.request<PodioTask[]>({
          auth,
          method: HttpMethod.GET,
          path: '/task/',
          query: {
            responsible: String(userId),
            limit: '100',
            view: 'full',
            sort_by: 'created_on',
            sort_desc: 'true'
          }
        });

        if (!tasks || tasks.length === 0) {
          return {
            options: [],
            placeholder: 'No tasks found assigned to you',
          };
        }

        return {
          options: tasks.map((task) => {
            let label = task.text || `Task ${task.task_id}`;

            if (task.status === 'completed') {
              label = `✓ ${label}`;
            } else if (task.due_date) {
              const dueDate = new Date(task.due_date);
              const today = new Date();
              if (dueDate < today) {
                label = `⚠️ ${label} (Overdue)`;
              } else {
                label = `📅 ${label}`;
              }
            }

            if (task.ref?.title) {
              label += ` → ${task.ref.title}`;
            }

            return {
              label,
              value: task.task_id,
            };
          }),
        };
      } catch (error) {
        return disabledOptions({ placeholder: 'Could not load tasks' });
      }
    },
  });
}

function commentObjectId<R extends boolean>({ required, displayName = 'Object', description = 'Up to 30 items, or 30 tasks assigned to you. For another, map its ID.' }: PropParams<R>) {
  return Property.Dropdown({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: ['type', 'appId', 'spaceId'],
    options: async ({ auth, type, appId, spaceId }) => {
      if (!auth || !type) {
        return disabledOptions({ placeholder: !auth ? 'Connect Podio first' : 'Choose Item or Task first' });
      }

      try {
        switch (type) {
          case 'item': {
            if (!appId) {
              return disabledOptions({ placeholder: 'Select an app first' });
            }
            const itemResponse = await podioApi.filterItems({ auth, appId, body: { limit: 30 } });
            return {
              options: itemResponse.items?.map((item) => ({
                label: item.title || `Item ${item.item_id}`,
                value: item.item_id,
              })) || [],
            };
          }

          case 'task': {
            const userInfo = await podioApi.getUserStatus({ auth });
            const userId = userInfo?.user?.user_id;

            if (!userId) {
              return disabledOptions({ placeholder: 'Could not load tasks' });
            }

            const taskQueryParams: Record<string, string> = {
              responsible: String(userId),
              limit: '30',
              view: 'full',
              sort_by: 'created_on',
              sort_desc: 'true'
            };

            if (spaceId) {
              taskQueryParams['space'] = String(spaceId);
            }

            const taskResponse = await podioClient.request<PodioTask[]>({
              auth,
              method: HttpMethod.GET,
              path: '/task/',
              query: taskQueryParams,
            });

            return {
              options: taskResponse?.map((task) => {
                let label = task.text || `Task ${task.task_id}`;
                if (task.ref?.title) {
                  label += ` → ${task.ref.title}`;
                }
                return {
                  label,
                  value: task.task_id,
                };
              }) || [],
            };
          }

          default:
            return {
              options: [],
              placeholder: 'Choose Item or Task first',
            };
        }
      } catch (error) {
        return disabledOptions({ placeholder: `Could not load ${type}s` });
      }
    },
  });
}

function itemFields<R extends boolean>({ required, displayName = 'App Fields', description }: PropParams<R>) {
  return Property.DynamicProperties({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: ['appId'],
    props: async ({ auth, appId }) => {
      if (!auth || !appId) {
        return {};
      }

      try {
        const app = await podioApi.getApp({ auth, appId });
        const fields = app.fields || [];

        if (!fields || fields.length === 0) {
          return {};
        }

        return buildFieldProps({ fields, forUpdate: false });
      } catch (error) {
        return {};
      }
    },
  });
}

function itemUpdateFields<R extends boolean>({ required, displayName = 'App Fields', description }: PropParams<R>) {
  return Property.DynamicProperties({
    auth: podioAuth,
    displayName,
    description,
    required,
    refreshers: ['appId'],
    props: async ({ auth, appId }) => {
      if (!auth || !appId) {
        return {};
      }

      try {
        const app = await podioApi.getApp({ auth, appId });
        const fields = app.fields || [];

        if (!fields || fields.length === 0) {
          return {};
        }

        return buildFieldProps({ fields, forUpdate: true });
      } catch (error) {
        return {};
      }
    },
  });
}

function silent<R extends boolean>({ required, displayName = 'Silent Mode', description = 'No notifications, and nothing in the activity stream.', advanced }: PropParams<R>) {
  return Property.Checkbox({
    displayName,
    description,
    required,
    defaultValue: false,
    advanced,
  });
}

function hook<R extends boolean>({ required, displayName = 'Run Webhooks', description = 'Turn off to skip webhooks for this change.', advanced }: PropParams<R>) {
  return Property.Checkbox({
    displayName,
    description,
    required,
    defaultValue: true,
    advanced,
  });
}

function buildFieldProps({ fields, forUpdate }: { fields: PodioAppField[]; forUpdate: boolean }): InputPropertyMap {
  const fieldProperties: InputPropertyMap = {};

  for (const field of fields) {
    try {
      const fieldKey = `field_${field.field_id}`;
      const fieldConfig = field.config;
      const fieldType = field.type;
      const isRequired = forUpdate ? false : fieldConfig.required || false;

      const baseProps = {
        displayName: fieldConfig.label,
        description: fieldDescription({ description: fieldConfig.description, hint: FIELD_HINTS[fieldType] }),
        required: isRequired,
      };

      switch (fieldType) {
        case 'text':
          fieldProperties[fieldKey] = Property.LongText(baseProps);
          break;

        case 'number':
          fieldProperties[fieldKey] = Property.Number(baseProps);
          break;

        case 'money':
          fieldProperties[fieldKey] = Property.Object(baseProps);
          break;

        case 'date':
          fieldProperties[fieldKey] = Property.Object(baseProps);
          break;

        case 'contact':
          fieldProperties[fieldKey] = Property.Number(baseProps);
          break;

        case 'member':
          fieldProperties[fieldKey] = Property.Number(baseProps);
          break;

        case 'app':
          fieldProperties[fieldKey] = Property.Number(baseProps);
          break;

        case 'category':
        case 'status': {
          let staticOptions: Array<{ label: string; value: string | number | undefined }> = [];

          if (fieldConfig.settings?.options && Array.isArray(fieldConfig.settings.options)) {
            staticOptions = fieldConfig.settings.options.map((option) => ({
              label: option.text || option.name || option.value || `Option ${option.id}`,
              value: option.id || option.value,
            }));
          }

          if (staticOptions.length > 0) {
            fieldProperties[fieldKey] = Property.StaticDropdown({
              ...baseProps,
              options: {
                options: staticOptions,
              },
            });
          } else {
            fieldProperties[fieldKey] = Property.Number({
              ...baseProps,
              description: fieldDescription({ description: fieldConfig.description, hint: 'The option ID.' }),
            });
          }
          break;
        }

        case 'email':
          fieldProperties[fieldKey] = Property.Object(baseProps);
          break;

        case 'phone':
          fieldProperties[fieldKey] = Property.Object(baseProps);
          break;

        case 'location':
          fieldProperties[fieldKey] = Property.ShortText(baseProps);
          break;

        case 'image':
        case 'file':
          fieldProperties[fieldKey] = Property.Number(baseProps);
          break;

        case 'progress':
          fieldProperties[fieldKey] = Property.Number(baseProps);
          break;

        default:
          fieldProperties[fieldKey] = Property.ShortText(baseProps);
      }
    } catch (fieldError) {
      const fieldKey = `field_${field.field_id}`;
      fieldProperties[fieldKey] = Property.ShortText({
        displayName: `${field.config?.label || 'Unknown Field'} (Fallback)`,
        description: `Field type "${field.type}" - Manual entry required. Original error: ${fieldError instanceof Error ? fieldError.message : 'Unknown error'}`,
        required: forUpdate ? false : field.config?.required || false,
      });
    }
  }

  return fieldProperties;
}

function fieldDescription({ description, hint }: { description: string | undefined; hint: string | undefined }): string | undefined {
  if (!description || !hint) {
    return description || hint || undefined;
  }
  const text = description.trimEnd();
  return `${text}${/[.!?]$/.test(text) ? '' : '.'} ${hint}`;
}

function appLabel({ app }: { app: PodioApp }): string {
  return `${app.config?.name || app.name}${app.space ? ` (${app.space.name})` : ''}`;
}

function disabledOptions({ placeholder }: { placeholder: string }): DropdownState<never> {
  return { disabled: true, options: [], placeholder };
}

export const podioProps = {
  orgId,
  spaceId,
  appId,
  itemId,
  refType,
  refId,
  fileId,
  taskId,
  commentObjectId,
  itemFields,
  itemUpdateFields,
  silent,
  hook,
};

const FILE_TYPE_ICONS: Record<string, string> = {
  'image': '🖼️',
  'video': '🎥',
  'audio': '🎵',
  'text': '📄',
  'application': '📁'
};

const REF_TYPE_PLURALS: Record<string, string> = {
  'item': 'items',
  'task': 'tasks',
  'status': 'status updates',
  'app': 'apps',
  'space': 'workspaces'
};

const FIELD_HINTS: Record<string, string> = {
  'text': 'Plain text, Markdown or HTML.',
  'money': 'Keys: value and currency. Empty currency: USD.',
  'date': 'Keys: start_date (YYYY-MM-DD), start_time (HH:MM:SS), end_date, end_time.',
  'contact': 'The contact\'s profile ID.',
  'member': 'The member\'s user ID.',
  'app': 'ID of an item in the linked app.',
  'email': 'Keys: value and type (work, home or other).',
  'phone': 'Keys: value and type (mobile, work, home, main or other).',
  'location': 'An address.',
  'image': 'ID of an uploaded file.',
  'file': 'ID of an uploaded file.',
  'progress': 'From 0 to 100.',
  'embed': 'The ID of a link already added to Podio.'
};

export type PropParams<R extends boolean> = { required: R; displayName?: string; description?: string; advanced?: boolean };
