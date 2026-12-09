// Keep typography legible even if the chosen swatch is white, black, or neon.
export const DEFAULT_CUSTOM_ACCENT = '#24518a';
export const isCustomAccent = (value: string | null): value is string =>
  value !== null && /^#[0-9a-f]{6}$/i.test(value);

const rgb = (hex: string) => [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16));
const luminance = (hex: string) => rgb(hex)
  .map(channel => channel / 255)
  .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  .reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);

const ratio = (left: string, right: string) => {
  const a = luminance(left);
  const b = luminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

const shade = (hex: string, end: number, amount: number) =>
  '#' + rgb(hex).map(channel => Math.round(channel + (end - channel) * amount).toString(16).padStart(2, '0')).join('');

export const customAccentTokens = (swatch: string, dark: boolean) => {
  const source = isCustomAccent(swatch) ? swatch.toLowerCase() : DEFAULT_CUSTOM_ACCENT;
  const backgrounds = dark ? ['#121212', '#1c1c1c', '#282828'] : ['#ffffff', '#f5f5f5'];
  const endpoint = dark ? 255 : 0;
  let color = source;
  for (let step = 1; step <= 100 && !backgrounds.every(background => ratio(color, background) >= 4.5); step++) {
    color = shade(source, endpoint, step / 100);
  }
  return { color, hover: shade(color, endpoint, 0.14) };
};
