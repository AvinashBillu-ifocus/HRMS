import { Bell, type LucideIcon } from 'lucide-react';

interface AlertButtonProps {
  label: string;
  count: number;
  active?: boolean;
  icon?: LucideIcon;
  iconClassName?: string;
  onClick: () => void;
}

export function AlertButton({ label, count, active, onClick, icon: Icon = Bell, iconClassName = '' }: AlertButtonProps) {
  if (count <= 0) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 aria-pressed:border-amber-500 aria-pressed:bg-amber-100"
    >
      <Icon className={`size-3.5 ${iconClassName}`} />
      {label} ({count})
    </button>
  );
}
