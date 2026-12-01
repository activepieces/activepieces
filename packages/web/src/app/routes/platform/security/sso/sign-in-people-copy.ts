import {
  EmailDomainWithUsage,
  SsoDomainVerificationStatus,
} from '@activepieces/shared';
import { t } from 'i18next';

function whoLosesSso({ emailDomains }: SignInPeopleCopyParams): string {
  const verifiedDomains = onlyVerified({ emailDomains });
  if (verifiedDomains.length === 0) {
    return t('People who use single sign-on will have to sign in another way.');
  }
  const count = countPeople({ verifiedDomains });
  if (verifiedDomains.length > LISTED_DOMAINS_LIMIT) {
    return t('samlWhoLosesSsoOnDomains', {
      count,
      domainCount: verifiedDomains.length,
    });
  }
  return t('samlWhoLosesSso', {
    count,
    domain: listDomains({ verifiedDomains }),
  });
}

function whoRegainsSso({ emailDomains }: SignInPeopleCopyParams): string {
  const verifiedDomains = onlyVerified({ emailDomains });
  if (verifiedDomains.length === 0) {
    return t('People can sign in with your identity provider again.');
  }
  if (verifiedDomains.length > LISTED_DOMAINS_LIMIT) {
    return t(
      'People with emails on your {domainCount} verified domains can sign in with your identity provider again.',
      { domainCount: verifiedDomains.length },
    );
  }
  return t(
    'People with {domain} emails can sign in with your identity provider again.',
    { domain: listDomains({ verifiedDomains }) },
  );
}

function googleChange({
  turningOn,
  emailDomains,
  scopedToDomains,
}: MethodChangeParams): string {
  const scope = scopeOf({ emailDomains, scopedToDomains });
  if (scope.kind === 'everyone') {
    return turningOn
      ? t('People can sign in with Google again.')
      : t('People can no longer sign in with Google.');
  }
  if (scope.kind === 'domainCount') {
    return turningOn
      ? t(
          'People with emails on your {domainCount} verified domains can sign in with Google again.',
          { domainCount: scope.domainCount },
        )
      : t(
          'People with emails on your {domainCount} verified domains can no longer sign in with Google.',
          { domainCount: scope.domainCount },
        );
  }
  return turningOn
    ? t('People with {domain} emails can sign in with Google again.', {
        domain: scope.domain,
      })
    : t('People with {domain} emails can no longer sign in with Google.', {
        domain: scope.domain,
      });
}

function emailChange({
  turningOn,
  emailDomains,
  scopedToDomains,
}: MethodChangeParams): string {
  const scope = scopeOf({ emailDomains, scopedToDomains });
  if (scope.kind === 'everyone') {
    return turningOn
      ? t('People can sign in with email and password again.')
      : t('People can no longer sign in with email and password.');
  }
  if (scope.kind === 'domainCount') {
    return turningOn
      ? t(
          'People with emails on your {domainCount} verified domains can sign in with email and password again.',
          { domainCount: scope.domainCount },
        )
      : t(
          'People with emails on your {domainCount} verified domains can no longer sign in with email and password.',
          { domainCount: scope.domainCount },
        );
  }
  return turningOn
    ? t(
        'People with {domain} emails can sign in with email and password again.',
        { domain: scope.domain },
      )
    : t(
        'People with {domain} emails can no longer sign in with email and password.',
        { domain: scope.domain },
      );
}

function scopeOf({
  emailDomains,
  scopedToDomains,
}: ScopeOfParams): PeopleScope {
  const verifiedDomains = onlyVerified({ emailDomains });
  if (!scopedToDomains || verifiedDomains.length === 0) {
    return { kind: 'everyone' };
  }
  if (verifiedDomains.length > LISTED_DOMAINS_LIMIT) {
    return { kind: 'domainCount', domainCount: verifiedDomains.length };
  }
  return { kind: 'domains', domain: listDomains({ verifiedDomains }) };
}

function onlyVerified({
  emailDomains,
}: SignInPeopleCopyParams): EmailDomainWithUsage[] {
  return emailDomains.filter(
    (emailDomain) =>
      emailDomain.verificationStatus === SsoDomainVerificationStatus.VERIFIED,
  );
}

function countPeople({ verifiedDomains }: VerifiedDomainsParams): number {
  return verifiedDomains.reduce(
    (total, emailDomain) => total + emailDomain.peopleCount,
    0,
  );
}

function listDomains({ verifiedDomains }: VerifiedDomainsParams): string {
  return verifiedDomains
    .map((emailDomain) => `@${emailDomain.domain}`)
    .join(', ');
}

const LISTED_DOMAINS_LIMIT = 2;

export const signInPeopleCopy = {
  whoLosesSso,
  whoRegainsSso,
  googleChange,
  emailChange,
};

type SignInPeopleCopyParams = {
  emailDomains: EmailDomainWithUsage[];
};

type VerifiedDomainsParams = {
  verifiedDomains: EmailDomainWithUsage[];
};

type MethodChangeParams = {
  turningOn: boolean;
  emailDomains: EmailDomainWithUsage[];
  scopedToDomains: boolean;
};

type ScopeOfParams = {
  emailDomains: EmailDomainWithUsage[];
  scopedToDomains: boolean;
};

type PeopleScope =
  | { kind: 'everyone' }
  | { kind: 'domainCount'; domainCount: number }
  | { kind: 'domains'; domain: string };
