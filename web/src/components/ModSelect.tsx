import { ChevronDown } from "lucide-preact";
import type { ComponentChildren } from "preact";
import { chooseMod, useMod } from "../lib/choice";
import { mods } from "../lib/mods";

export function ModIcon({ id, size = 24 }: { id: string; size?: number }) {
  return <img class="mod-icon" src={`/mods/${id}.png`} width={size} height={size} alt="" />;
}

export function Select({ label, value, options, onChange, children }: {
  label: string;
  value: string;
  options: string[][];
  onChange: (value: string) => void;
  children?: ComponentChildren;
}) {
  return (
    <span class="select">
      {children}
      <select aria-label={label} value={value} onChange={(event) => onChange(event.currentTarget.value)}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden />
    </span>
  );
}

export function ModSelect() {
  const mod = useMod();
  return (
    <Select label="The mod you use" value={mod.id} options={mods.map((each) => [each.id, each.name])} onChange={chooseMod}>
      <ModIcon id={mod.id} />
    </Select>
  );
}
