import { t } from 'i18next';

const MIN_LENGTH = 8;
const MAX_LENGTH = 64;
const SPECIAL_CHARACTER_REGEX = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/;
const LOWERCASE_REGEX = /[a-z]/;
const UPPERCASE_REGEX = /[A-Z]/;
const NUMBER_REGEX = /[0-9]/;

function hasValidLength(password: string): boolean {
  return password.length >= MIN_LENGTH && password.length <= MAX_LENGTH;
}

function list(): PasswordRule[] {
  return [
    {
      id: 'length',
      label: t('8 to 64 characters'),
      condition: hasValidLength,
      failsEarly: (password) => password.length > MAX_LENGTH,
    },
    {
      id: 'special',
      label: t('A special character'),
      condition: (password) => SPECIAL_CHARACTER_REGEX.test(password),
      failsEarly: () => false,
    },
    {
      id: 'lowercase',
      label: t('A lowercase letter'),
      condition: (password) => LOWERCASE_REGEX.test(password),
      failsEarly: () => false,
    },
    {
      id: 'uppercase',
      label: t('An uppercase letter'),
      condition: (password) => UPPERCASE_REGEX.test(password),
      failsEarly: () => false,
    },
    {
      id: 'number',
      label: t('A number'),
      condition: (password) => NUMBER_REGEX.test(password),
      failsEarly: () => false,
    },
  ];
}

function validate(password: string): true | string {
  const passesAll = list().every((rule) => rule.condition(password));
  return passesAll || t('Use a password that meets every requirement below.');
}

export const passwordRules = { list, validate };

type PasswordRule = {
  id: string;
  label: string;
  condition: (password: string) => boolean;
  failsEarly: (password: string) => boolean;
};
