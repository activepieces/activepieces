import {
  ShieldCheck,
  ShieldMode,
  ShieldPolicy,
  ShieldRule,
  shieldPolicy,
} from '@activepieces/core-guardrails';
import { apId } from '@activepieces/core-utils';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  Layers,
  LockKeyhole,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash,
  Zap,
} from 'lucide-react';
import { useState } from 'react';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
  SaveBar,
  useSaveBarGuard,
} from '@/app/components/admin';
import { RowDataWithActions } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { agentShieldHooks, agentShieldLabels } from '@/features/agent-shield';

import { ShieldRuleDialog } from './shield-rule-dialog';

export default function AgentShieldPolicyPage() {
  const {
    data: policy,
    isLoading,
    isError,
    refetch,
  } = agentShieldHooks.usePolicy();
  if (isLoading || isError || !policy) {
    return (
      <PolicyEditor
        policy={undefined}
        isLoading={isLoading}
        isError={isError}
        onRetry={refetch}
      />
    );
  }
  return (
    <PolicyEditor
      key={policy.updated ?? 'recommended'}
      policy={policy}
      isLoading={false}
      isError={false}
      onRetry={refetch}
    />
  );
}

function PolicyEditor({
  policy,
  isLoading,
  isError,
  onRetry,
}: PolicyEditorProps) {
  const [rules, setRules] = useState<ShieldRule[]>(policy?.rules ?? []);
  const [dirty, setDirty] = useState(false);
  const { mutate: savePolicy, isPending: isSaving } =
    agentShieldHooks.useSavePolicy();
  const { mutate: resetPolicy, isPending: isResetting } =
    agentShieldHooks.useResetPolicy();
  const leaveGuard = useSaveBarGuard({ dirty, saving: isSaving });
  const checkLabels = agentShieldLabels.checks();
  const stageLabels = agentShieldLabels.stages();
  const actionLabels = agentShieldLabels.actions();

  const changeRules = (next: ShieldRule[]) => {
    setRules(next);
    setDirty(true);
  };
  const ruleOf = (id: string) =>
    rules.find((existing) => existing.id === id) ?? rules[0];
  const replaceRule = (rule: ShieldRule) =>
    changeRules(
      rules.map((existing) => (existing.id === rule.id ? rule : existing)),
    );

  const columns: ColumnDef<RowDataWithActions<ShieldRule>, unknown>[] = [
    {
      accessorKey: 'enabled',
      size: 60,
      header: () => <span className="sr-only">{t('Enabled')}</span>,
      cell: ({ row }) => (
        <Switch
          aria-label={t('Enabled')}
          checked={row.original.enabled}
          onCheckedChange={(enabled) =>
            replaceRule({ ...ruleOf(row.original.id), enabled })
          }
        />
      ),
    },
    {
      accessorKey: 'name',
      size: 260,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Rule')}
          icon={ShieldAlert}
        />
      ),
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="text-sm">{row.original.name}</span>
          <span className="text-xs text-gray-11">
            {checkLabels[row.original.check]}
          </span>
        </div>
      ),
    },
    {
      accessorKey: 'stages',
      size: 260,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Where it runs')}
          icon={Layers}
        />
      ),
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.stages.map((stage) => (
            <Badge key={stage} variant="outline">
              {stageLabels[stage]}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      accessorKey: 'action',
      size: 180,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Action')} icon={Zap} />
      ),
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Badge variant={agentShieldLabels.actionVariant(row.original.action)}>
            {actionLabels[row.original.action]}
          </Badge>
          {row.original.mode === ShieldMode.MONITOR && (
            <Badge variant="secondary">{t('Monitor only')}</Badge>
          )}
        </div>
      ),
    },
    {
      id: 'actions',
      cell: ({ row }) => {
        const rule = ruleOf(row.original.id);
        return (
          <div className="flex items-center justify-end gap-1">
            <ShieldRuleDialog rule={rule} onSave={replaceRule}>
              <Button variant="ghost" size="icon-sm" aria-label={t('Edit')}>
                <Pencil className="size-4" />
              </Button>
            </ShieldRuleDialog>
            {!FLOOR_RULE_IDS.includes(rule.id) && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('Delete')}
                onClick={() =>
                  changeRules(
                    rules.filter((existing) => existing.id !== rule.id),
                  )
                }
              >
                <Trash className="size-4 text-danger-11" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <AdminPage>
      <AdminPageHeader
        title={t('Agent Shield')}
        description={t(
          'Guardrails that check what agents read, call and say, and keep sensitive data away from model providers',
        )}
      >
        <Button
          variant="outline"
          loading={isResetting}
          disabled={policy?.isDefault !== false}
          onClick={() => resetPolicy()}
        >
          <RotateCcw className="size-4" />
          {t('Reset to recommended')}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button disabled={!policy}>
              <Plus className="size-4" />
              {t('Add rule')}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {Object.values(ShieldCheck).map((check) => (
              <DropdownMenuItem
                key={check}
                onSelect={() =>
                  changeRules([
                    ...rules,
                    shieldPolicy.template({ check, id: apId() }),
                  ])
                }
              >
                {checkLabels[check]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </AdminPageHeader>
      <Alert>
        <LockKeyhole className="size-4" />
        <AlertTitle>
          {t('Sensitive data never reaches model providers')}
        </AlertTitle>
        <AlertDescription>
          {t(
            'Personal, financial and secret values are swapped for tokens before any prompt leaves the platform, and restored only when a tool runs. This protection is always on and cannot be turned off.',
          )}
        </AlertDescription>
      </Alert>
      <AdminDataTable
        emptyStateTextTitle={t('No rules')}
        emptyStateTextDescription={t('Add a rule to start guarding agents')}
        emptyStateIcon={<ShieldAlert />}
        columns={columns}
        page={policy ? { data: rules, next: null, previous: null } : undefined}
        isLoading={isLoading}
        isError={isError}
        errorStateEntity={t('Agent Shield policy')}
        onRetry={onRetry}
        hidePagination={true}
      />
      <SaveBar
        dirty={dirty}
        saving={isSaving}
        leaveGuard={leaveGuard}
        onSave={() => savePolicy(rules)}
        onDiscard={() => {
          setRules(policy?.rules ?? []);
          setDirty(false);
        }}
      />
    </AdminPage>
  );
}

const FLOOR_RULE_IDS = shieldPolicy.modelBoundaryFloor().map((rule) => rule.id);

type PolicyEditorProps = {
  policy: ShieldPolicy | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
};
