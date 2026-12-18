/** Shared labeled slider used across settings and setup screens. */
export function SliderField({ label, value, min, max, step, onChange, format }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <div>
      <div className="flex justify-between items-center mb-1.5"><label className="text-xs text-white/55">{label}</label><span className="text-xs text-violet-200 font-mono">{format(value)}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} className="w-full h-1.5 bg-white/[0.05] rounded-full appearance-none cursor-pointer accent-violet-400" />
    </div>
  );
}
