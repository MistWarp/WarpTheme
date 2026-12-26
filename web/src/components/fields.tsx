import { useEffect, useState } from "preact/hooks";
import { Minus, Plus, RotateCcw } from "lucide-preact";
import { readHex } from "../lib/colour";

/* A colour as a swatch that opens the browser's picker, and its hex code. */
export function ColourField({ id, label, value, own = true, onChange, onReset }: {
  id?: string;
  label: string;
  value: string;
  own?: boolean;
  onChange: (value: string) => void;
  onReset?: () => void;
}) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  return (
    <div class="colour" id={id}>
      <input type="color" aria-label={label} value={value} onInput={(event) => onChange(event.currentTarget.value)} />
      <span>{label}</span>
      <input
        class="hex"
        aria-label={`${label}, hex code`}
        value={typed}
        spellcheck={false}
        maxLength={7}
        onInput={(event) => {
          setTyped(event.currentTarget.value);
          const colour = readHex(event.currentTarget.value);
          if (colour && event.currentTarget.value.replace("#", "").length === 6) onChange(colour);
        }}
        onBlur={() => {
          const colour = readHex(typed);
          if (colour) onChange(colour);
          setTyped(colour || value);
        }}
      />
      {onReset && (
        <button type="button" class="icon" aria-label={`Use the usual ${label.toLowerCase()}`} title="Use the usual colour" disabled={!own} onClick={onReset}>
          <RotateCcw size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

/* A number to type, with buttons either side. */
export function NumberField({ label, value, unit = "", low, high, step, wrap, onChange }: {
  label: string;
  value: number;
  unit?: string;
  low: number;
  high: number;
  step: number;
  wrap?: boolean;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState(String(value));
  useEffect(() => setTyped(String(value)), [value]);
  const set = (next: number) => {
    const size = high - low;
    onChange(wrap ? ((next - low) % size + size) % size + low : Math.min(high, Math.max(low, next)));
  };
  return (
    <div class="number">
      <span>{label}</span>
      <div>
        <button type="button" class="icon" aria-label={`Less ${label.toLowerCase()}`} onClick={() => set(value - step)}><Minus size={15} aria-hidden /></button>
        <input
          inputMode="numeric"
          aria-label={unit ? `${label}, ${unit}` : label}
          value={typed}
          onInput={(event) => setTyped(event.currentTarget.value)}
          onBlur={() => {
            const next = Number.parseFloat(typed);
            if (Number.isFinite(next)) set(Math.round(next));
            else setTyped(String(value));
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              set(value + (event.key === "ArrowUp" ? step : -step));
            }
          }}
        />
        <span class="dim">{unit === "percent" ? "%" : unit === "degrees" ? "°" : ""}</span>
        <button type="button" class="icon" aria-label={`More ${label.toLowerCase()}`} onClick={() => set(value + step)}><Plus size={15} aria-hidden /></button>
      </div>
    </div>
  );
}

export function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (value: T) => void }) {
  return (
    <fieldset class="choices">
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.id} class={option.id === value ? "on" : ""}>
            <input type="radio" name={label} checked={option.id === value} onChange={() => onChange(option.id)} />
            {option.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
