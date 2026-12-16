import { isNil } from '@activepieces/core-utils';
import {
  aiProviderUtils,
  AI_TOOL_SERVICES,
  AIProviderModelType,
  AiProviderToolConfig,
  AIProviderWithoutSensitiveData,
  AiToolCapability,
  AiToolConfigWithoutSensitiveData,
  AiToolProvider,
  AiToolServiceConfig,
  CreateAiToolConfigRequest,
  formErrors,
  isAiToolService,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';

import { adminLayout } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  aiProviderQueries,
  aiToolConfigMutations,
} from '@/features/platform-admin';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { apiErrors } from '@/lib/api-errors';

import { aiCapabilitySources, AiToolCapabilityInfo } from './catalog';

const formSchema = z.object({
  source: z.string().min(1, formErrors.required),
  apiKey: z.string(),
  modelId: z.string(),
  baseUrl: z.string(),
});
type FormValues = z.infer<typeof formSchema>;

export function AiCapabilityDialog({
  capabilityInfo,
  existingConfig,
  savedConfigs,
  onSaved,
  children,
}: {
  capabilityInfo: AiToolCapabilityInfo;
  existingConfig?: AiToolConfigWithoutSensitiveData;
  savedConfigs: AiToolConfigWithoutSensitiveData[];
  onSaved: () => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      {open && (
        <CapabilityForm
          capabilityInfo={capabilityInfo}
          existingConfig={existingConfig}
          savedConfigs={savedConfigs}
          onClose={() => setOpen(false)}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}

function CapabilityForm({
  capabilityInfo,
  existingConfig,
  savedConfigs,
  onClose,
  onSaved,
}: {
  capabilityInfo: AiToolCapabilityInfo;
  existingConfig?: AiToolConfigWithoutSensitiveData;
  savedConfigs: AiToolConfigWithoutSensitiveData[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: providers = [] } = aiProviderQueries.useAiProviderConfigs();
  const aiProviders = aiCapabilitySources.eligibleProviders({
    capability: capabilityInfo.capability,
    providers,
  });
  const activeConfig = existingConfig?.enabled ? existingConfig : undefined;
  const existingChoice = AiProviderToolConfig.safeParse(activeConfig?.config);
  const isEmbeddings =
    capabilityInfo.capability === AiToolCapability.EMBEDDINGS;
  const needsModel =
    isEmbeddings ||
    capabilityInfo.capability === AiToolCapability.IMAGE_GENERATION;
  const defaultSource = pickDefaultSource({
    preferred: existingChoice.success
      ? existingChoice.data.aiProviderId
      : activeConfig?.provider,
    sourceIds: [
      ...aiProviders.map((p) => p.id),
      ...capabilityInfo.providers.map((p) => p.id),
    ],
    fallback: isNil(existingConfig)
      ? capabilityInfo.providers[0]?.id ?? aiProviders[0]?.id ?? AUTO_SOURCE
      : AUTO_SOURCE,
  });
  const savedRowOf = (sourceId: string) =>
    savedConfigs.find((config) => config.provider === sourceId);
  const savedBaseUrl = (sourceId: string): string => {
    const saved = AiToolServiceConfig.safeParse(savedRowOf(sourceId)?.config);
    return saved.success ? saved.data.baseUrl : '';
  };
  const firstEmbeddingModel = (sourceId: string): string => {
    const provider = aiProviders.find((p) => p.id === sourceId);
    return isEmbeddings && !isNil(provider)
      ? aiProviderUtils.embeddingModelIds(provider)[0] ?? ''
      : '';
  };
  const hasSavedKey = (sourceId: string) =>
    savedRowOf(sourceId)?.hasApiKey === true;
  const isSaved = (sourceId: string) => !isNil(savedRowOf(sourceId));
  const form = useForm<FormValues>({
    resolver: zodResolver(
      formSchema.superRefine((values, ctx) => {
        const aiSource = aiProviders.some((p) => p.id === values.source);
        if (values.source === AUTO_SOURCE) {
          return;
        }
        const keepsSavedKey = hasSavedKey(values.source);
        const spec = serviceSpecOf(values.source);
        if (
          spec?.baseUrl &&
          !AiToolServiceConfig.safeParse({ baseUrl: values.baseUrl }).success
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['baseUrl'],
            message: 'Enter a valid URL',
          });
        }
        if (
          !aiSource &&
          !spec?.keyOptional &&
          !keepsSavedKey &&
          values.apiKey.length === 0
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['apiKey'],
            message: formErrors.required,
          });
        }
        if (aiSource && needsModel && values.modelId.length === 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['modelId'],
            message: formErrors.required,
          });
        }
      }),
    ),
    mode: 'onChange',
    defaultValues: {
      source: defaultSource,
      apiKey: '',
      modelId:
        (existingChoice.success ? existingChoice.data.modelId : undefined) ??
        firstEmbeddingModel(defaultSource),
      baseUrl: savedBaseUrl(defaultSource),
    },
  });
  const source = form.watch('source');
  const sourceSpec = serviceSpecOf(source);
  const selectedAiProvider = aiProviders.find((p) => p.id === source);
  const {
    data: models = [],
    isLoadingError: isModelsError,
    refetch: refetchModels,
  } = aiProviderQueries.useConfigModels(
    needsModel && !isEmbeddings ? selectedAiProvider?.id : undefined,
  );
  const modelOptions = isNil(selectedAiProvider)
    ? []
    : isEmbeddings
    ? aiProviderUtils
        .embeddingModelIds(selectedAiProvider)
        .map((id) => ({ id, name: id }))
    : models.filter(
        (model) =>
          model.type === AIProviderModelType.IMAGE &&
          modelAllowed({ model, provider: selectedAiProvider }),
      );

  const selectedModel = modelOptions.find(
    (model) => model.id === form.watch('modelId'),
  );

  const saveCallbacks: SaveCallbacks = {
    onSuccess: () => {
      onSaved();
      onClose();
    },
    success: { verb: 'saved', name: capabilityInfo.name },
    onError: (error) => {
      form.setError('root.serverError', {
        type: 'manual',
        message: apiErrors.userFacingMessage(
          error,
          t('Failed to save. Please check the API key and try again.'),
        ),
      });
    },
  };
  const { mutate, isPending } =
    aiToolConfigMutations.useUpsertAiToolConfig(saveCallbacks);
  const { mutate: reenable, isPending: isReenabling } =
    aiToolConfigMutations.useUpdateAiToolConfig(saveCallbacks);
  const saving = isPending || isReenabling;
  const keepOpen = (event: Event) => {
    if (saving) {
      event.preventDefault();
    }
  };

  const handleSubmit = (values: FormValues) => {
    form.clearErrors('root.serverError');
    if (values.source === AUTO_SOURCE) {
      if (isNil(activeConfig)) {
        onClose();
        return;
      }
      reenable({ id: activeConfig.id, request: { enabled: false } });
      return;
    }
    const savedRow = savedRowOf(values.source);
    const reusesSavedKey =
      !isNil(savedRow) &&
      !sourceSpec?.baseUrl &&
      savedRow.hasApiKey &&
      values.apiKey.length === 0;
    if (reusesSavedKey) {
      reenable({ id: savedRow.id, request: { enabled: true } });
      return;
    }
    const request: CreateAiToolConfigRequest = isNil(selectedAiProvider)
      ? {
          capability: capabilityInfo.capability,
          provider: z.enum(AiToolProvider).parse(values.source),
          ...(values.apiKey.length > 0
            ? { auth: { apiKey: values.apiKey } }
            : {}),
          ...(sourceSpec?.baseUrl
            ? { config: { baseUrl: values.baseUrl } }
            : {}),
          enabled: true,
        }
      : {
          capability: capabilityInfo.capability,
          provider: AiToolProvider.AI_PROVIDER,
          config: {
            aiProviderId: selectedAiProvider.id,
            ...(needsModel ? { modelId: values.modelId } : {}),
          },
          enabled: true,
        };
    mutate(request);
  };

  const autoNote = autoNoteOf(capabilityInfo.capability);
  const selectedProvider = capabilityInfo.providers.find(
    (p) => p.id === source,
  );
  const sourceCount = aiProviders.length + capabilityInfo.providers.length;

  return (
    <DialogContent
      className={adminLayout.dialog.md}
      showCloseButton={!saving}
      onEscapeKeyDown={keepOpen}
      onPointerDownOutside={keepOpen}
      onInteractOutside={keepOpen}
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{capabilityInfo.name}</DialogTitle>
            <DialogDescription>{capabilityInfo.description}</DialogDescription>
          </DialogHeader>

          {sourceCount > 0 && (
            <FormField
              control={form.control}
              name="source"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Source')}</FormLabel>
                  <Select
                    value={field.value}
                    onValueChange={(value) => {
                      field.onChange(value);
                      form.setValue('modelId', firstEmbeddingModel(value));
                      form.setValue('apiKey', '');
                      form.setValue('baseUrl', savedBaseUrl(value));
                    }}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="ai-capability-source">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value={AUTO_SOURCE}>
                        {t('Auto (recommended)')}
                      </SelectItem>
                      {aiProviders.map((provider) => (
                        <SelectItem key={provider.id} value={provider.id}>
                          {provider.name}
                        </SelectItem>
                      ))}
                      {capabilityInfo.providers.map((provider) => (
                        <SelectItem key={provider.id} value={provider.id}>
                          <span className="flex items-center gap-2">
                            {provider.name}
                            {isSaved(provider.id) && (
                              <span className="text-gray-11">{t('Saved')}</span>
                            )}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {selectedAiProvider && needsModel && (
            <FormField
              control={form.control}
              name="modelId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {isEmbeddings ? t('Embedding model') : t('Image model')}
                  </FormLabel>
                  <Select
                    key={source}
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="ai-capability-model">
                        <SelectValue placeholder={t('Choose a model')}>
                          {selectedModel && (
                            <span className="flex min-w-0 items-baseline gap-2">
                              <span className="truncate">
                                {selectedModel.name}
                              </span>
                              {selectedModel.name !== selectedModel.id && (
                                <span className="truncate text-xs text-gray-11">
                                  {selectedModel.id}
                                </span>
                              )}
                            </span>
                          )}
                        </SelectValue>
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {isModelsError && (
                        <DataFetchErrorState
                          variant="inline"
                          entity={t('models')}
                          onRetry={refetchModels}
                          className="justify-between px-2"
                        />
                      )}
                      {modelOptions.map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                          <span className="flex flex-col">
                            <span>{model.name}</span>
                            {model.name !== model.id && (
                              <span className="text-xs text-gray-11">
                                {model.id}
                              </span>
                            )}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {isEmbeddings && sourceCount > 0 && (
            <p className="text-xs text-gray-11">
              {t(
                'Files already in knowledge bases are re-indexed with the new key or model in the background.',
              )}
            </p>
          )}

          {sourceCount === 0 && (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-gray-11">
                {t(
                  'Add a key that serves all projects and supports embeddings, such as OpenAI, Google, Azure, OpenRouter, or a LiteLLM or OpenAI-compatible key with an embedding model.',
                )}
              </p>
              <Button asChild variant="outline" size="sm">
                <Link to="/platform/ai">{t('Add a provider key')}</Link>
              </Button>
            </div>
          )}

          {sourceSpec?.baseUrl && (
            <FormField
              control={form.control}
              name="baseUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Base URL')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      autoComplete="off"
                      placeholder="http://searxng.internal:8080"
                      data-testid="ai-capability-base-url"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {source === AUTO_SOURCE && (
            <p className="text-sm text-gray-11">{autoNote}</p>
          )}

          {!selectedAiProvider && source !== AUTO_SOURCE && sourceCount > 0 && (
            <FormField
              control={form.control}
              name="apiKey"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {sourceSpec?.keyOptional
                      ? t('API Key (optional)')
                      : t('API Key')}
                  </FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="password"
                      autoComplete="off"
                      data-testid="ai-capability-api-key"
                      placeholder={
                        hasSavedKey(source)
                          ? t('Enter a new key to replace the saved one')
                          : t('Paste your API key')
                      }
                    />
                  </FormControl>
                  {selectedProvider && (
                    <a
                      href={selectedProvider.signupUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-gray-11 hover:underline"
                      {...adminControl(AdminControl.AI_API_KEY_LINK)}
                    >
                      {sourceSpec?.keyOptional
                        ? t('How to set up {provider}', {
                            provider: selectedProvider.name,
                          })
                        : t('Get a {provider} API key', {
                            provider: selectedProvider.name,
                          })}
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {form.formState.errors.root?.serverError && (
            <p
              className="text-sm text-danger-11"
              data-testid="ai-capability-error"
            >
              {form.formState.errors.root.serverError.message}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              {t('Cancel')}
            </Button>
            <Button
              type="submit"
              disabled={
                sourceCount === 0 ||
                (!isNil(selectedAiProvider) && needsModel && isModelsError)
              }
              loading={saving}
              {...adminControl(AdminControl.AI_CAPABILITY_SUBMIT)}
              data-testid="ai-capability-submit"
            >
              {t('Save')}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </DialogContent>
  );
}

function autoNoteOf(capability: AiToolCapability): string {
  switch (capability) {
    case AiToolCapability.WEB_SEARCH:
      return t('The chat model searches on its own, when it can.');
    case AiToolCapability.IMAGE_GENERATION:
      return t("Images use your chat key's own image model, when it has one.");
    case AiToolCapability.WEB_SCRAPING:
      return t(
        'Pages are read with a basic fetch. JavaScript-heavy pages need Firecrawl or Apify.',
      );
    case AiToolCapability.EMBEDDINGS:
      return t('Knowledge bases use your chat key, then Activepieces credits.');
  }
}

function serviceSpecOf(source: string) {
  return isAiToolService(source) ? AI_TOOL_SERVICES[source] : undefined;
}

function pickDefaultSource({
  preferred,
  sourceIds,
  fallback,
}: {
  preferred: string | undefined;
  sourceIds: string[];
  fallback: string;
}): string {
  return !isNil(preferred) && sourceIds.includes(preferred)
    ? preferred
    : fallback;
}

function modelAllowed({
  model,
  provider,
}: {
  model: { id: string };
  provider: AIProviderWithoutSensitiveData;
}): boolean {
  return (
    provider.modelScope !== 'selected' || provider.modelIds.includes(model.id)
  );
}

const AUTO_SOURCE = 'auto';

type SaveCallbacks = Parameters<
  typeof aiToolConfigMutations.useUpsertAiToolConfig
>[0];
