import { t } from 'i18next';
import { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function ProjectPickerButton({
  projects,
  defaultProjectId,
  pending,
  onCreate,
  variant = 'outline',
  size,
  className,
  icon,
  label,
  testId,
}: {
  projects: ProjectPickerOption[];
  defaultProjectId?: string;
  pending: boolean;
  onCreate: (projectId: string) => void;
  variant?: 'outline' | 'default' | 'ghost';
  size?: 'sm';
  className?: string;
  icon: ReactNode;
  label: string;
  testId?: string;
}) {
  const directProjectId =
    defaultProjectId ?? (projects.length === 1 ? projects[0].id : undefined);

  if (directProjectId !== undefined) {
    return (
      <Button
        variant={variant}
        size={size}
        className={className}
        loading={pending}
        data-testid={testId}
        onClick={() => onCreate(directProjectId)}
      >
        {icon}
        {label}
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={variant}
          size={size}
          className={className}
          loading={pending}
          data-testid={testId}
        >
          {icon}
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[220px]">
        <DropdownMenuLabel className="text-xs font-normal text-gray-11">
          {t('Create it in')}
        </DropdownMenuLabel>
        {projects.map((project) => (
          <DropdownMenuItem
            key={project.id}
            onSelect={() => onCreate(project.id)}
          >
            {project.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type ProjectPickerOption = { id: string; name: string };
