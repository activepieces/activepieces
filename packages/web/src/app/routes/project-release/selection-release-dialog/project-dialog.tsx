import { t } from 'i18next';
import { useState } from 'react';

import { SearchableSelect } from '@/components/custom/searchable-select';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { projectCollectionUtils } from '@/features/projects';

export function ProjectSelectionDialog({
  projectId,
  open,
  setOpen,
  onSelect,
}: ProjectSelectionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-[400px]">
        <ProjectSelectionForm
          key={open ? 'open' : 'closed'}
          projectId={projectId}
          onCancel={() => setOpen(false)}
          onSelect={(project) => {
            setOpen(false);
            onSelect(project);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function ProjectSelectionForm({
  projectId,
  onCancel,
  onSelect,
}: {
  projectId: string;
  onCancel: () => void;
  onSelect: (project: { id: string; displayName: string }) => void;
}) {
  const { data: projects } = projectCollectionUtils.useAll();
  const options = (projects ?? [])
    .filter((project) => project.id !== projectId)
    .map((project) => ({ label: project.displayName, value: project.id }));
  const [selected, setSelected] = useState<string | null>(
    options[0]?.value ?? null,
  );
  const [showError, setShowError] = useState(false);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const project = options.find((option) => option.value === selected);
        if (!project) {
          setShowError(true);
          return;
        }
        onSelect({ id: project.value, displayName: project.label });
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('Create release from another project')}</DialogTitle>
        <DialogDescription>
          {t('Pick the project to copy changes from. You review them next.')}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label>{t('Project')}</Label>
        <SearchableSelect
          onChange={(value) => {
            setSelected(value);
            setShowError(false);
          }}
          value={selected ?? undefined}
          placeholder={t('Search projects...')}
          options={options}
        />
        {showError && (
          <p className="text-sm text-danger-11">
            {t('Please select a project')}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" type="button" onClick={onCancel}>
          {t('Cancel')}
        </Button>
        <Button type="submit">{t('Review changes')}</Button>
      </DialogFooter>
    </form>
  );
}

type ProjectSelectionDialogProps = {
  projectId: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  onSelect: (project: { id: string; displayName: string }) => void;
};
