/* Colour sums, done the way OSL's colors package does them on the server.
   tests/server.test.ts checks that the two agree. */

type Rgb = [number, number, number];

export function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const byte = (value: number) => Math.round(Math.min(255, Math.max(0, value)));

function toHex(channels: number[]): string {
  return `#${channels.map((channel) => byte(channel).toString(16).padStart(2, "0")).join("")}`;
}

export function mix(a: string, b: string, amount: number): string {
  const from = rgb(a);
  const to = rgb(b);
  return toHex(from.map((channel, i) => channel + (to[i] - channel) * amount));
}

const places = (value: number, count: number) => Number(value.toFixed(count));

export function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = rgb(hex).map((channel) => channel / 255);
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  const l = (high + low) / 2;
  const range = high - low;
  if (range === 0) return { h: 0, s: 0, l: places(l, 4) };
  const s = l > 0.5 ? range / (2 - high - low) : range / (high + low);
  let h = high === r ? ((g - b) / range) % 6 : high === g ? (b - r) / range + 2 : (r - g) / range + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h: places(h, 2), s: places(s, 4), l: places(l, 4) };
}

export function fromHsl(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

export function lighten(hex: string, amount: number): string {
  const { h, s, l } = hsl(hex);
  return fromHsl(h, s, Math.min(1, Math.max(0, l + amount)));
}

export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/* WCAG contrast, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/* The colour nearest to this one that stands out enough, as MistWarp picks it. */
export function readableOn(colour: string, behind: string, ratio: number): string {
  if (contrast(colour, behind) >= ratio) return colour;
  for (let step = 1; step <= 20; step++)
    for (const target of ["#000000", "#ffffff"]) {
      const found = mix(colour, target, Math.min(step * 0.05, 1));
      if (contrast(found, behind) >= ratio) return found;
    }
  return colour;
}

/* What a person typed as #rrggbb, or "" when it isn't a hex colour. */
export function readHex(value: string): string {
  const digits = value.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`;
  if (/^[0-9a-f]{3}$/.test(digits)) return `#${[...digits].map((digit) => digit + digit).join("")}`;
  return "";
}
