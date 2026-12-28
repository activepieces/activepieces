import { ReactNode } from 'react';

export function ImpactRow({ icon, title, children }: ImpactRowProps) {
  return (
    <div className="flex items-start gap-3 px-3.5 py-3">
      <span className="flex h-5 shrink-0 items-center">{icon}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-gray-12">{title}</span>
        {children}
      </div>
    </div>
  );
}

type ImpactRowProps = {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
};
