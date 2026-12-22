import type { ReactNode } from "react";

type SwitchOption<Value> = { value: Value; label: string };
type SwitchProps<Value> = {
  label: string;
  options: SwitchOption<Value>[];
  value: Value;
  isSmall?: boolean;
  onChange: (value: Value) => void;
};

export function Switch<Value extends string>(props: SwitchProps<Value>): ReactNode {
  const { label, options, value, isSmall = false, onChange } = props;
  return (
    <div className={isSmall ? "switch small" : "switch"} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
