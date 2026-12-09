import { Button } from '@/components/ui/button';

export function CardFooter({ leading, primary }: CardFooterProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0 px-0 whitespace-nowrap text-gray-11 hover:bg-transparent"
        onClick={leading.onClick}
      >
        {leading.label}
      </Button>
      <Button
        type="button"
        size="sm"
        variant={primary.destructive ? 'destructive' : 'default'}
        className="ms-auto shrink-0 px-3.5 font-medium whitespace-nowrap"
        onClick={primary.onClick}
      >
        {primary.label}
      </Button>
    </div>
  );
}

type CardFooterProps = {
  leading: {
    label: string;
    onClick: () => void;
  };
  primary: {
    label: string;
    onClick: () => void;
    destructive?: boolean;
  };
};
