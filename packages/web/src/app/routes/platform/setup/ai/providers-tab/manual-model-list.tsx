import {
  AIProviderModelType,
  AIProviderSuggestedModel,
  AIProviderTestModelResult,
  ProviderModelConfig,
} from '@activepieces/shared';
import { t } from 'i18next';
import { FlaskConical, ListPlus, Plus, X } from 'lucide-react';
import { useId, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { aiProviderApi } from '@/features/platform-admin';

import { LoadModelsDialog } from './load-models-dialog';

export function ManualModelList({
  configId,
  models,
  suggestedModels = [],
  canLoadFromServer = false,
  canTestModel = false,
  tiersByModel = new Map(),
  onChange,
}: {
  configId: string;
  models: ProviderModelConfig[];
  suggestedModels?: AIProviderSuggestedModel[];
  canLoadFromServer?: boolean;
  canTestModel?: boolean;
  tiersByModel?: Map<string, string[]>;
  onChange: (models: ProviderModelConfig[]) => void;
}) {
  const suggestionListId = useId();
  const unusedSuggestions = suggestedModels
    .map((model) => model.id)
    .filter((modelId) => !models.some((model) => model.modelId === modelId));
  const [draftId, setDraftId] = useState('');
  const [draftType, setDraftType] = useState<AIProviderModelType>(
    AIProviderModelType.TEXT,
  );
  const [loadOpen, setLoadOpen] = useState(false);
  const [testResults, setTestResults] = useState<
    Record<string, AIProviderTestModelResult>
  >({});
  const [testingModelIds, setTestingModelIds] = useState<string[]>([]);
  const add = () => {
    const modelId = draftId.trim();
    if (
      modelId.length === 0 ||
      models.some((model) => model.modelId === modelId)
    ) {
      return;
    }
    onChange([
      ...models,
      { modelId, modelName: modelId, modelType: draftType },
    ]);
    setDraftId('');
  };
  const testModel = async (modelId: string) => {
    if (testingModelIds.includes(modelId)) {
      return;
    }
    setTestingModelIds((current) => [...current, modelId]);
    try {
      const result = await aiProviderApi.testModel(configId, modelId);
      setTestResults((current) => ({ ...current, [modelId]: result }));
    } catch (error) {
      setTestResults((current) => ({
        ...current,
        [modelId]: {
          ok: false,
          latencyMs: 0,
          message: loadErrorMessage(error),
        },
      }));
    } finally {
      setTestingModelIds((current) =>
        current.filter((currentId) => currentId !== modelId),
      );
    }
  };

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 p-4">
        <Input
          className="max-w-xs"
          list={suggestionListId}
          value={draftId}
          onChange={(event) => setDraftId(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
          placeholder={t('e.g. openai/gpt-4o')}
        />
        <datalist id={suggestionListId}>
          {unusedSuggestions.map((modelId) => (
            <option key={modelId} value={modelId} />
          ))}
        </datalist>
        <Select
          value={draftType}
          onValueChange={(value) => setDraftType(modelTypeOf(value))}
        >
          <SelectTrigger className="w-28 shrink-0" aria-label={t('Model Type')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.values(AIProviderModelType).map((type) => (
              <SelectItem key={type} value={type}>
                {modelTypeLabel(type)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" size="sm" onClick={add}>
          <Plus className="size-4" />
          {t('Add')}
        </Button>
        {canLoadFromServer && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLoadOpen(true)}
          >
            <ListPlus className="size-4" />
            {t('Load models from server')}
          </Button>
        )}
      </div>
      {models.length === 0 ? (
        <p className="border-t border-gray-6 p-4 text-sm text-gray-11">
          {t(
            'This provider cannot list models automatically — add the model ids you want to expose.',
          )}
        </p>
      ) : (
        <div className="flex flex-col border-t border-gray-6">
          {models.map((model) => (
            <div
              key={model.modelId}
              className="flex flex-col border-b border-gray-6 last:border-b-0"
            >
              <div className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-sm">
                  {model.modelId}
                </span>
                {tiersByModel.has(model.modelId) && (
                  <Badge variant="info" className="shrink-0">
                    {t('Used by {tiers}', {
                      tiers: tiersByModel.get(model.modelId)?.join(', '),
                    })}
                  </Badge>
                )}
                <button
                  type="button"
                  title={t('Model Type')}
                  onClick={() =>
                    onChange(
                      models.map((current) =>
                        current.modelId === model.modelId
                          ? { ...current, modelType: toggleModelType(current) }
                          : current,
                      ),
                    )
                  }
                  className="rounded-md border border-gray-6 px-2 py-0.5 text-xs text-gray-11 transition-colors hover:bg-gray-3 hover:text-gray-12"
                >
                  {modelTypeLabel(model.modelType)}
                </button>
                {canTestModel && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={testingModelIds.includes(model.modelId)}
                    onClick={() => testModel(model.modelId)}
                  >
                    <FlaskConical className="size-3.5" />
                    {t('Test')}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('Remove')}
                  disabled={tiersByModel.has(model.modelId)}
                  onClick={() =>
                    onChange(
                      models.filter(
                        (current) => current.modelId !== model.modelId,
                      ),
                    )
                  }
                >
                  <X className="size-3.5" />
                </Button>
              </div>
              {testResults[model.modelId] && (
                <p
                  className={
                    testResults[model.modelId].ok
                      ? 'px-4 pb-2.5 text-xs text-gray-11'
                      : 'px-4 pb-2.5 text-xs text-danger-11'
                  }
                >
                  {testResultText(testResults[model.modelId])}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      {loadOpen && (
        <LoadModelsDialog
          configId={configId}
          existingModelIds={models.map((model) => model.modelId)}
          onAdd={(added) => onChange([...models, ...added])}
          onClose={() => setLoadOpen(false)}
        />
      )}
    </div>
  );
}

function modelTypeOf(value: string): AIProviderModelType {
  return value === AIProviderModelType.IMAGE
    ? AIProviderModelType.IMAGE
    : AIProviderModelType.TEXT;
}

function modelTypeLabel(modelType: AIProviderModelType): string {
  return modelType === AIProviderModelType.IMAGE ? t('Image') : t('Text');
}

function toggleModelType(model: ProviderModelConfig): AIProviderModelType {
  return model.modelType === AIProviderModelType.IMAGE
    ? AIProviderModelType.TEXT
    : AIProviderModelType.IMAGE;
}

function testResultText(result: AIProviderTestModelResult): string {
  if (result.ok) {
    return t('Replied in {latency} ms: {reply}', {
      latency: result.latencyMs,
      reply: result.reply ?? t('No reply'),
    });
  }
  const detail = result.message ?? t('The model did not answer.');
  return result.statusCode === undefined
    ? detail
    : t('HTTP {status}: {message}', {
        status: result.statusCode,
        message: detail,
      });
}

function loadErrorMessage(error: unknown): string {
  if (isApiError(error)) {
    return (
      error.response?.data?.params?.message ??
      error.response?.data?.message ??
      error.message
    );
  }
  return error instanceof Error ? error.message : String(error);
}

function isApiError(error: unknown): error is {
  message: string;
  response?: {
    data?: { message?: string; params?: { message?: string } };
  };
} {
  return (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string' &&
    'response' in error
  );
}
