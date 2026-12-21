import { useId, useMemo } from 'react';
import type { NodeIndex } from '../../engine/hierarchy';
import { buildScopeOptions, type ScopeOption } from '../../engine/sessionQueue';

export interface ScopeSelectProps {
  index: NodeIndex;
  value: string | null;
  onChange: (nodeId: string | null) => void;
  label?: string;
  id?: string;
  className?: string;
}

function formatScopeOptionLabel(option: ScopeOption): string {
  if (option.type === 'all' || option.depth === 0) {
    return option.label;
  }
  return `${'\u00A0\u00A0'.repeat(option.depth)}› ${option.label}`;
}

export function ScopeSelect({
  index,
  value,
  onChange,
  label = 'Périmètre',
  id,
  className = '',
}: ScopeSelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  const options = useMemo(() => buildScopeOptions(index), [index]);

  const effectiveValue =
    value !== null && options.some((opt) => opt.id === value) ? value : '';

  return (
    <div className={`space-y-1.5 ${className}`}>
      <label
        htmlFor={selectId}
        className="block text-xs font-medium text-neutral-600 dark:text-neutral-300"
      >
        {label}
      </label>
      <select
        id={selectId}
        value={effectiveValue}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next.length > 0 ? next : null);
        }}
        className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
      >
        {options.map((option) => (
          <option key={option.id ?? '__all__'} value={option.id ?? ''}>
            {formatScopeOptionLabel(option)}
          </option>
        ))}
      </select>
    </div>
  );
}
