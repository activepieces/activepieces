import { ReactNode } from 'react';

export const ListMessage = ({
  icon,
  title,
  description,
  action,
  testId,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  testId?: string;
}) => {
  return (
    <div
      className="flex flex-col items-start gap-2 border-t border-gray-6 px-4 py-12"
      data-testid={testId}
    >
      <span className="text-gray-11 [&_svg]:size-5">{icon}</span>
      <h2 className="text-base font-semibold text-gray-12">{title}</h2>
      {description && <p className="text-sm text-gray-11">{description}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
};
