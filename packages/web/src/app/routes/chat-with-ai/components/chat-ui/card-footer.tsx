import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function CardFooter({ leading, primary, busy }: CardFooterProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0 px-0 whitespace-nowrap text-gray-11 hover:bg-transparent"
        disabled={busy}
        onClick={leading.onClick}
      >
        {leading.label}
      </Button>
      <Button
        type="button"
        size="sm"
        variant={primary.destructive ? 'destructive' : 'default'}
        className={cn(
          'ms-auto shrink-0 px-3.5 font-medium whitespace-nowrap',
          primary.loading && 'disabled:opacity-100',
        )}
        disabled={busy && !primary.loading}
        loading={primary.loading}
        aria-busy={primary.loading || undefined}
        aria-label={primary.loading ? primary.label : undefined}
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
    loading?: boolean;
  };
  busy: boolean;
};
