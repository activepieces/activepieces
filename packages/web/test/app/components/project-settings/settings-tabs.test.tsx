/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { Permission } from '@activepieces/core-utils';
import { ProjectType } from '@activepieces/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { UseFormReturn } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectSettingsDialog } from '@/app/components/project-settings';

const access = vi.hoisted(() => ({ granted: new Set<string>() }));
const project = vi.hoisted(() => ({ type: 'PERSONAL' }));
const device = vi.hoisted(() => ({ mobile: false }));

vi.mock('i18next', () => ({
  t: (key: string) => key,
  default: { language: 'en' },
}));

vi.mock('@/hooks/authorization-hooks', () => ({
  useAuthorization: () => ({
    checkAccess: (permission: string) => access.granted.has(permission),
  }),
}));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: true }) },
}));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: { plan: { embeddingEnabled: false } },
    }),
  },
}));

vi.mock('@/hooks/user-hooks', () => ({
  userHooks: { getCurrentUserPlatformRole: () => 'MEMBER' },
}));

vi.mock('@/features/projects', () => ({
  projectCollectionUtils: {
    useCurrentProject: () => ({
      project: {
        id: 'p1',
        type: project.type,
        displayName: 'Northwind',
        icon: { color: 'BLUE' },
        plan: null,
      },
    }),
    update: vi.fn(),
  },
}));

vi.mock('@/features/alerts', () => ({
  alertQueries: { useAlertsEmailList: () => ({ data: [] }) },
}));

vi.mock('@/features/projects/components/ap-project-display', () => ({
  ApProjectDisplay: () => null,
}));

vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => device.mobile }));

vi.mock('@/components/ui/sonner', () => ({
  internalErrorMessage: () => 'error',
}));

vi.mock('@/lib/api', () => ({ api: {} }));

vi.mock('@/components/custom/delete-dialog', () => ({
  ConfirmationDeleteDialog: () => null,
}));

vi.mock('@/app/components/project-settings/form-defaults', () => ({
  projectSettingsFormDefaults: () => ({ projectName: 'Northwind' }),
}));

vi.mock('@/app/components/project-settings/general', () => ({
  GeneralSettings: ({
    form,
  }: {
    form: UseFormReturn<{ projectName: string }>;
  }) => (
    <>
      <p>general settings</p>
      <input aria-label="project name" {...form.register('projectName')} />
    </>
  ),
  projectNameError: () => undefined,
}));

vi.mock('@/app/components/project-settings/members', () => ({
  MembersSettings: () => <p>members settings</p>,
}));

vi.mock('@/app/components/project-settings/alerts', () => ({
  AlertsSettings: () => <p>alerts settings</p>,
}));

vi.mock('@/app/components/project-settings/pieces', () => ({
  PiecesSettings: () => <p>pieces settings</p>,
}));

vi.mock('@/app/components/project-settings/environment', () => ({
  EnvironmentSettings: () => <p>environment settings</p>,
}));

describe('ProjectSettingsDialog opened on a tab', () => {
  beforeEach(() => {
    access.granted = new Set();
    project.type = ProjectType.PERSONAL;
    device.mobile = false;
  });

  it('shows a tab the user can see', () => {
    project.type = ProjectType.TEAM;
    access.granted = new Set([Permission.READ_PROJECT_MEMBER]);

    renderOn({ tab: 'members' });

    expect(screen.getByText('members settings')).toBeTruthy();
  });

  it('does not show members to a user who cannot read them', () => {
    project.type = ProjectType.TEAM;

    renderOn({ tab: 'members' });

    expect(screen.queryByText('members settings')).toBeNull();
    expect(screen.getByText('general settings')).toBeTruthy();
  });

  it('does not show members on a personal project', () => {
    access.granted = new Set([Permission.READ_PROJECT_MEMBER]);

    renderOn({ tab: 'members' });

    expect(screen.queryByText('members settings')).toBeNull();
    expect(screen.getByText('pieces settings')).toBeTruthy();
  });

  it('does not show the environment without release access', () => {
    renderOn({ tab: 'environment' });

    expect(screen.queryByText('environment settings')).toBeNull();
  });
});

describe('ProjectSettingsDialog on a phone', () => {
  beforeEach(() => {
    device.mobile = true;
    project.type = ProjectType.TEAM;
    access.granted = new Set([
      Permission.READ_PROJECT_MEMBER,
      Permission.WRITE_PROJECT,
    ]);
  });

  it('opens a tab from the menu and goes back to it', () => {
    renderOn({ tab: 'general' });
    expect(screen.queryByText('members settings')).toBeNull();

    fireEvent.click(screen.getByTestId('project-settings-tab-members'));
    expect(screen.getByText('members settings')).toBeTruthy();
    expect(screen.queryByTestId('project-settings-tab-members')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('project-settings-tab-members')).toBeTruthy();
  });

  it('keeps the save bar on the menu while edits are unsaved', async () => {
    renderOn({ tab: 'general' });
    fireEvent.click(screen.getByTestId('project-settings-tab-general'));
    fireEvent.change(screen.getByLabelText('project name'), {
      target: { value: 'Northwind EU' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(await screen.findByText('You have unsaved changes.')).toBeTruthy();
    expect(screen.getByTestId('project-settings-save')).toBeTruthy();
  });
});

function renderOn({
  tab,
}: {
  tab: 'general' | 'members' | 'alerts' | 'pieces' | 'environment';
}) {
  render(
    <ProjectSettingsDialog
      open={true}
      onClose={() => undefined}
      initialTab={tab}
    />,
  );
}
