import {
  AIProviderModelType,
  AIProviderSuggestedModel,
  ProviderModelConfig,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { aiProviderApi, aiProviderKeys } from '@/features/platform-admin';

export function LoadModelsDialog({
  configId,
  existingModelIds,
  onAdd,
  onClose,
}: {
  configId: string;
  existingModelIds: string[];
  onAdd: (models: ProviderModelConfig[]) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const {
    data: models = [],
    isPending,
    isError,
    error,
  } = useQuery({
    queryKey: [...aiProviderKeys.configModels(configId), 'suggested-models'],
    queryFn: () => aiProviderApi.listSuggestedModelsForConfig(configId),
    retry: false,
  });
  const filtered = models.filter((model) =>
    model.id.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const selectedAvailableIds = selectedIds.filter(
    (modelId) => !existingModelIds.includes(modelId),
  );

  const toggle = (modelId: string) => {
    setSelectedIds((current) =>
      current.includes(modelId)
        ? current.filter((currentId) => currentId !== modelId)
        : [...current, modelId],
    );
  };

  const addSelected = () => {
    const additions = models
      .filter((model) => selectedAvailableIds.includes(model.id))
      .map((model) => ({
        modelId: model.id,
        modelName: model.id,
        modelType: AIProviderModelType.TEXT,
      }));
    if (additions.length === 0) {
      return;
    }
    onAdd(additions);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('Load models from server')}</DialogTitle>
          <DialogDescription>
            {t(
              'Chat models this server lists for the key. Pick the ones to add.',
            )}
          </DialogDescription>
        </DialogHeader>

        {isPending ? (
          <p className="py-6 text-sm text-gray-11">{t('Loading models…')}</p>
        ) : isError ? (
          <p className="rounded-md border border-danger-6 bg-danger-2 p-3 text-sm text-danger-11">
            {loadErrorMessage(error)}
          </p>
        ) : (
          <div className="flex min-h-0 flex-col gap-3">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('Search models')}
            />
            <div className="flex max-h-80 flex-col overflow-y-auto rounded-md border border-gray-6">
              {filtered.length === 0 ? (
                <p className="p-4 text-sm text-gray-11">
                  {t('No models found')}
                </p>
              ) : (
                filtered.map((model) => (
                  <ModelRow
                    key={model.id}
                    model={model}
                    added={existingModelIds.includes(model.id)}
                    selected={selectedIds.includes(model.id)}
                    onToggle={() => toggle(model.id)}
                  />
                ))
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            disabled={selectedAvailableIds.length === 0}
            onClick={addSelected}
          >
            {t('Add selected')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ModelRow({
  model,
  added,
  selected,
  onToggle,
}: {
  model: AIProviderSuggestedModel;
  added: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <label className="flex items-center gap-3 border-b border-gray-6 px-3 py-2.5 last:border-b-0">
      <Checkbox
        checked={added || selected}
        disabled={added}
        onCheckedChange={onToggle}
      />
      <span className="min-w-0 flex-1 truncate font-mono text-sm">
        {model.id}
      </span>
      {model.shutdownDate && (
        <span className="shrink-0 text-xs text-gray-11">
          {t('Shuts down on {date}', { date: model.shutdownDate })}
        </span>
      )}
      {added && (
        <Badge variant="info" className="shrink-0">
          {t('Added')}
        </Badge>
      )}
    </label>
  );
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
