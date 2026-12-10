import { t } from 'i18next';
import { FolderX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { authenticationSession } from '@/lib/authentication-session';

export const NoProjectsState = () => {
  return (
    <div className="flex h-full w-full items-center justify-center px-4 py-12">
      <div className="flex w-full max-w-[400px] flex-col">
        <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-gray-3 text-gray-11">
          <FolderX className="size-5" aria-hidden />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-gray-12">
          {t("You're not in a project yet")}
        </h1>
        <p className="mt-2 text-sm text-gray-11 text-pretty">
          {t(
            'Ask an admin of your organization to add you to a project. It shows up here as soon as they do.',
          )}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button size="lg" onClick={() => window.location.reload()}>
            {t('Check again')}
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={() => authenticationSession.logOut()}
          >
            {t('Sign out')}
          </Button>
        </div>
      </div>
    </div>
  );
};
