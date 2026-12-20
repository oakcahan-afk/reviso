import { useId } from 'react';

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  showLabel?: boolean;
  disabled?: boolean;
  className?: string;
}

export function Switch({
  checked,
  onChange,
  label,
  showLabel = false,
  disabled = false,
  className = '',
}: SwitchProps) {
  const id = useId();

  const toggle = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (!disabled) {
      onChange(!checked);
    }
  };

  return (
    <div
      className={`inline-flex items-center gap-2 ${className}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        title={showLabel ? undefined : label}
        disabled={disabled}
        onClick={toggle}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-neutral-950 disabled:cursor-not-allowed disabled:opacity-50 ${
          checked
            ? 'bg-neutral-900 dark:bg-neutral-100'
            : 'bg-neutral-200 dark:bg-neutral-700'
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform dark:bg-neutral-950 ${
            checked ? 'translate-x-4.5' : 'translate-x-0.5'
          }`}
        />
      </button>
      {showLabel && (
        <label
          htmlFor={id}
          className="cursor-pointer select-none text-xs font-medium text-neutral-600 dark:text-neutral-300"
        >
          {label}
        </label>
      )}
    </div>
  );
}
