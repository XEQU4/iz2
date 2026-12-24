import "./controls.css";

/** A row of mutually exclusive choices with a thumb that slides to the pick. */
export function Segmented<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) {
  const index = options.findIndex((option) => option.value === value);
  return (
    <div className="segmented" role="group" aria-label={label}>
      {index >= 0 && (
        <span
          className="segmented-thumb"
          aria-hidden="true"
          style={{
            width: `calc((100% - 6px) / ${options.length})`,
            transform: `translateX(${index * 100}%)`,
          }}
        />
      )}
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
