import { t } from 'i18next';
import { Check, Circle, X } from 'lucide-react';

import { cn } from '@/lib/utils';

import { passwordRules } from '../utils/password-validation-utils';

const PasswordRequirementsList = ({
  password,
  isSubmitted,
  id,
}: {
  password: string;
  isSubmitted: boolean;
  id?: string;
}) => {
  const rules = passwordRules.list();
  return (
    <ul
      id={id}
      aria-label={t('Password requirements')}
      className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs max-sm:grid-cols-1"
    >
      {rules.map((rule) => {
        const passed = rule.condition(password);
        const failed = !passed && (isSubmitted || rule.failsEarly(password));
        const Icon = passed ? Check : failed ? X : Circle;
        return (
          <li
            key={rule.id}
            className={cn(
              'flex items-center gap-1.5',
              passed
                ? 'text-success-11'
                : failed
                ? 'text-danger-11'
                : 'text-gray-11',
            )}
          >
            <Icon aria-hidden className="size-3.5 shrink-0" />
            <span>{rule.label}</span>
          </li>
        );
      })}
    </ul>
  );
};

PasswordRequirementsList.displayName = 'PasswordRequirementsList';

export { PasswordRequirementsList };
