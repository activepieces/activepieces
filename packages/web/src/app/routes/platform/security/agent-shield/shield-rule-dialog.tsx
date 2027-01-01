import {
  ShieldAction,
  ShieldMode,
  ShieldRule,
  ShieldStage,
} from '@activepieces/core-guardrails';
import { formErrors, parseToJsonIfPossible } from '@activepieces/core-utils';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Textarea } from '@/components/ui/textarea';
import { agentShieldLabels } from '@/features/agent-shield';

export function ShieldRuleDialog({
  rule,
  onSave,
  children,
}: ShieldRuleDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <ShieldRuleForm
          key={open ? 'open' : 'closed'}
          rule={rule}
          onSave={(saved) => {
            onSave(saved);
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ShieldRuleForm({
  rule,
  onSave,
  onCancel,
}: {
  rule: ShieldRule;
  onSave: (rule: ShieldRule) => void;
  onCancel: () => void;
}) {
  const form = useForm<RuleFormValues>({
    resolver: zodResolver(RuleFormSchema),
    defaultValues: defaultValuesOf(rule),
    mode: 'onChange',
  });
  const stageLabels = agentShieldLabels.stages();
  const actionLabels = agentShieldLabels.actions();
  const modeLabels = agentShieldLabels.modes();

  const handleSubmit = (values: RuleFormValues) => {
    form.clearErrors('root.serverError');
    const parsed = ShieldRule.safeParse({
      ...rule,
      name: values.name,
      stages: values.stages,
      action: values.action,
      mode: values.mode,
      config: parseToJsonIfPossible(values.config),
    });
    if (!parsed.success) {
      form.setError('root.serverError', {
        type: 'manual',
        message: t('The rule settings are not valid for this check.'),
      });
      return;
    }
    onSave(parsed.data);
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className="flex flex-col gap-4"
      >
        <DialogHeader>
          <DialogTitle>{t('Edit rule')}</DialogTitle>
          <DialogDescription>
            {agentShieldLabels.checks()[rule.check]}
          </DialogDescription>
        </DialogHeader>
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Name')}</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="stages"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Where it runs')}</FormLabel>
              <div className="grid grid-cols-2 gap-2">
                {Object.values(ShieldStage).map((stage) => (
                  <label
                    key={stage}
                    className="flex items-center gap-2 text-sm"
                  >
                    <Checkbox
                      checked={field.value.includes(stage)}
                      onCheckedChange={(checked) =>
                        field.onChange(
                          checked === true
                            ? [...field.value, stage]
                            : field.value.filter((value) => value !== stage),
                        )
                      }
                    />
                    {stageLabels[stage]}
                  </label>
                ))}
              </div>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="action"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Action')}</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {Object.values(ShieldAction).map((action) => (
                      <SelectItem key={action} value={action}>
                        {actionLabels[action]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="mode"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Mode')}</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {Object.values(ShieldMode).map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {modeLabels[mode]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormField
          control={form.control}
          name="config"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Settings (JSON)')}</FormLabel>
              <FormControl>
                <Textarea {...field} rows={8} className="font-mono text-xs" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {form.formState.errors.root?.serverError && (
          <p className="text-sm text-danger-11">
            {form.formState.errors.root.serverError.message}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('Cancel')}
          </Button>
          <Button type="submit">{t('Apply')}</Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

function defaultValuesOf(rule: ShieldRule): RuleFormValues {
  return {
    name: rule.name,
    stages: rule.stages,
    action: rule.action,
    mode: rule.mode,
    config: JSON.stringify(rule.config, null, 2),
  };
}

const RuleFormSchema = z.object({
  name: z.string().min(1, formErrors.required),
  stages: z.array(z.enum(ShieldStage)).min(1, formErrors.required),
  action: z.enum(ShieldAction),
  mode: z.enum(ShieldMode),
  config: z.string().min(1, formErrors.required),
});

type RuleFormValues = z.infer<typeof RuleFormSchema>;
type ShieldRuleDialogProps = {
  rule: ShieldRule;
  onSave: (rule: ShieldRule) => void;
  children: ReactNode;
};
