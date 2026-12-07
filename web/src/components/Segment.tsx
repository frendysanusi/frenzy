interface Props<T> {
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
  labelledBy: string;
}

export function Segment<T extends string | number>({ options, value, onChange, labelledBy }: Props<T>) {
  return (
    <div className="segment" role="group" aria-labelledby={labelledBy}>
      {options.map(([option, label]) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>
          {label}
        </button>
      ))}
    </div>
  );
}
