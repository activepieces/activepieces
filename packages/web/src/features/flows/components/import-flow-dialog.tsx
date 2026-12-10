import { isNil, tryCatch } from '@activepieces/core-utils';
import {
  PopulatedFlow,
  TelemetryEventName,
  UncategorizedFolderId,
  Template,
} from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { HttpStatusCode } from 'axios';
import { t } from 'i18next';
import JSZip from 'jszip';
import { TriangleAlert } from 'lucide-react';
import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { LoadingSpinner } from '@/components/custom/spinner';
import { useEmbedding } from '@/components/providers/embed-provider';
import { useTelemetry } from '@/components/providers/telemetry-provider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTrigger,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
} from '@/components/ui/select';
import { internalErrorToast } from '@/components/ui/sonner';
import { foldersApi } from '@/features/folders/api/folders-api';
import { foldersHooks } from '@/features/folders/hooks/folders-hooks';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

import { FormError } from '../../../components/ui/form';
import { flowHooks } from '../hooks/flow-hooks';
import { templateUtils } from '../utils/template-parser';

export type ImportFlowDialogProps =
  | {
      insideBuilder: false;
      onRefresh: () => void;
      folderId: string;
    }
  | {
      insideBuilder: true;
      flowId: string;
      savePendingEdits: () => Promise<void>;
    };

const readTemplateJson = async (
  templateFile: File,
): Promise<Template | null> => {
  return new Promise((resolve) => {
    const reader = new FileReader();

    reader.onload = () => {
      const template = templateUtils.parseTemplate(reader.result as string);
      resolve(template);
    };
    reader.onerror = () => resolve(null);
    reader.readAsText(templateFile);
  });
};

const ImportFlowDialog = (
  props: ImportFlowDialogProps & {
    children?: React.ReactNode;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
  },
) => {
  const { capture } = useTelemetry();
  const { embedState } = useEmbedding();
  const [templates, setTemplates] = useState<Template[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [internalOpen, setInternalOpen] = useState(false);
  const isDialogOpen = props.open ?? internalOpen;
  const setIsDialogOpen = (open: boolean) => {
    setInternalOpen(open);
    props.onOpenChange?.(open);
  };
  const [failedFiles, setFailedFiles] = useState<string[]>([]);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string | undefined>(
    props.insideBuilder ? undefined : props.folderId,
  );

  const { folders, isLoading } = foldersHooks.useFolders();

  const navigate = useNavigate();

  const { mutate: importFlows, isPending } = useMutation<
    PopulatedFlow[],
    Error,
    Template[]
  >({
    mutationFn: async (templates: Template[]) => {
      if (props.insideBuilder) {
        if (templates.length === 0) {
          throw new Error('No template selected');
        }
        const flow = await flowHooks.importFlowIntoExisting({
          template: templates[0],
          existingFlowId: props.flowId,
        });
        return [flow];
      }

      const folder =
        !isNil(selectedFolderId) && selectedFolderId !== UncategorizedFolderId
          ? await foldersApi.get(selectedFolderId)
          : undefined;

      return flowHooks.importFlowsFromTemplates({
        templates,
        projectId: authenticationSession.getProjectId()!,
        folderName: folder?.displayName,
      });
    },

    onSuccess: (flows: PopulatedFlow[]) => {
      capture({
        name: TelemetryEventName.FLOW_IMPORTED_USING_FILE,
        payload: {
          location: props.insideBuilder
            ? 'inside the builder'
            : 'inside dashboard',
          multiple: flows.length > 1,
        },
      });

      toast.success(
        t(`flowsImported`, {
          flowsCount: flows.length,
        }),
      );

      setIsDialogOpen(false);

      if (props.insideBuilder) {
        navigate(`/flow-import-redirect/${flows[0].id}`);
        return;
      }

      if (flows.length === 1) {
        navigate(`/flows/${flows[0].id}`);
        return;
      }

      props.onRefresh();
    },
    onError: (err) => {
      if (
        api.isError(err) &&
        err.response?.status === HttpStatusCode.BadRequest
      ) {
        setErrorMessage(t('Template file is invalid'));
        console.log(err);
      } else {
        internalErrorToast();
      }
    },
  });

  const handleSubmit = async () => {
    if (templates.length === 0) {
      setErrorMessage(
        failedFiles.length
          ? t(
              'No valid templates found. The following files failed to import: ',
            ) + failedFiles.join(', ')
          : t('Please select a file first'),
      );
    } else {
      setErrorMessage('');
      if (props.insideBuilder) {
        const { error: saveError } = await tryCatch(props.savePendingEdits);
        if (!isNil(saveError)) {
          return;
        }
      }
      importFlows(templates);
    }
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setIsReadingFile(true);
    await readSelectedFile(event).finally(() => setIsReadingFile(false));
  };

  const readSelectedFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = event.target.files;
    if (!files?.[0]) return;

    setTemplates([]);
    setFailedFiles([]);
    setErrorMessage('');
    const file = files[0];
    const newTemplates: Template[] = [];
    const isZipFile =
      file.type === 'application/zip' ||
      file.type === 'application/x-zip-compressed';
    if (isZipFile && !props.insideBuilder) {
      const zip = new JSZip();
      const zipContent = await zip.loadAsync(file);
      const jsonFiles = Object.keys(zipContent.files).filter((fileName) =>
        fileName.endsWith('.json'),
      );

      for (const fileName of jsonFiles) {
        const fileData = await zipContent.files[fileName].async('string');
        const template = await readTemplateJson(new File([fileData], fileName));
        if (template) {
          newTemplates.push(template);
        } else {
          setFailedFiles((prevFailedFiles) => [...prevFailedFiles, fileName]);
        }
      }
    } else if (file.type === 'application/json') {
      const template = await readTemplateJson(file);
      if (template) {
        newTemplates.push(template);
      } else {
        setFailedFiles((prevFailedFiles) => [...prevFailedFiles, file.name]);
      }
    } else {
      setErrorMessage(t('Unsupported file type'));
      return;
    }
    setTemplates(newTemplates);
  };
  return (
    <Dialog
      open={isDialogOpen}
      onOpenChange={(open) => {
        setIsDialogOpen(open);
        if (!open) {
          setErrorMessage('');
          setTemplates([]);
          setFailedFiles([]);
        }
      }}
    >
      {props.children && (
        <DialogTrigger asChild>{props.children}</DialogTrigger>
      )}
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <div className="flex flex-col gap-3">
            <DialogTitle>{t('Import Flow')}</DialogTitle>
          </div>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {props.insideBuilder && (
            <Alert variant="warning">
              <TriangleAlert className="h-4 w-4" />
              <AlertDescription>
                {t('Importing a flow will overwrite your current one.')}
              </AlertDescription>
            </Alert>
          )}
          <div className="w-full flex flex-col gap-2 justify-between items-start">
            <span className="w-16 text-sm font-medium text-gray-11">
              {t('Flow')}
            </span>
            <Input
              id="file-input"
              data-testid="import-flow-file-input"
              aria-label={t('Flow')}
              type="file"
              accept={props.insideBuilder ? '.json' : '.json,.zip'}
              ref={fileInputRef}
              disabled={isReadingFile}
              onChange={handleFileChange}
            />
          </div>
          {!props.insideBuilder && !embedState.hideFolders && (
            <div className="w-full flex flex-col gap-2 justify-between items-start">
              <span className="w-16 text-sm font-medium text-gray-11">
                {t('Folder')}
              </span>
              {isLoading ? (
                <div className="flex justify-center items-center w-full">
                  <LoadingSpinner />
                </div>
              ) : (
                <Select
                  onValueChange={(value) => setSelectedFolderId(value)}
                  defaultValue={selectedFolderId}
                >
                  <SelectTrigger>
                    <SelectValue
                      defaultValue={selectedFolderId}
                      placeholder={t('Select a folder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>{t('Folders')}</SelectLabel>
                      <SelectItem value={UncategorizedFolderId}>
                        {t('Uncategorized')}
                      </SelectItem>
                      {folders?.map((folder) => (
                        <SelectItem key={folder.id} value={folder.id}>
                          {folder.displayName}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            </div>
          )}
        </div>
        {errorMessage && (
          <FormError
            formMessageId="import-flow-error-message"
            data-testid="import-flow-error"
            className="mt-4"
          >
            {errorMessage}
          </FormError>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setIsDialogOpen(false)}
            disabled={isPending}
          >
            {t('Cancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            loading={isPending}
            disabled={isReadingFile}
          >
            {t('Import')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export { ImportFlowDialog };
