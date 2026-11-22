const TAILWIND_COLOR_PALETTE: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  transparent: '#00000000',
  'slate-50': '#f8fafc',
  'slate-100': '#f1f5f9',
  'slate-200': '#e2e8f0',
  'slate-300': '#cbd5e1',
  'slate-400': '#94a3b8',
  'slate-500': '#64748b',
  'slate-600': '#475569',
  'slate-700': '#334155',
  'slate-800': '#1e293b',
  'slate-900': '#0f172a',
  'slate-950': '#020617',
  'emerald-50': '#ecfdf5',
  'emerald-100': '#d1fae5',
  'emerald-200': '#a7f3d0',
  'emerald-500': '#10b981',
  'emerald-600': '#059669',
  'emerald-700': '#047857',
  'blue-500': '#3b82f6',
  'blue-600': '#2563eb',
  'rose-500': '#f43f5e',
  'rose-600': '#e11d48',
  'amber-500': '#f59e0b',
  'amber-600': '#d97706',
};

export interface RgbColor {
  r: number;
  g: number;
  b: number;
  a?: number;
}

export function parseColorToRgb(color: string): RgbColor | null {
  if (!color || typeof color !== 'string') return null;
  const clean = color.trim().toLowerCase().replace(/^text-|^bg-|^border-/, '');

  if (TAILWIND_COLOR_PALETTE[clean]) {
    return parseColorToRgb(TAILWIND_COLOR_PALETTE[clean]);
  }

  // Hex: #fff, #ffffff, #ffffff80
  if (clean.startsWith('#')) {
    const hex = clean.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
  }

  // rgb/rgba
  const rgbMatch = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(clean);
  if (rgbMatch) {
    return {
      r: Number(rgbMatch[1]),
      g: Number(rgbMatch[2]),
      b: Number(rgbMatch[3]),
      a: rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1,
    };
  }

  return null;
}

export function calculateLuminance(rgb: RgbColor): number {
  const [r, g, b] = [rgb.r, rgb.g, rgb.b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function calculateContrastRatio(color1: string, color2: string): number {
  const rgb1 = parseColorToRgb(color1);
  const rgb2 = parseColorToRgb(color2);

  if (!rgb1 || !rgb2) return 1;

  const lum1 = calculateLuminance(rgb1);
  const lum2 = calculateLuminance(rgb2);

  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);

  const ratio = (lighter + 0.05) / (darker + 0.05);
  return Math.round(ratio * 100) / 100;
}

export interface WcagContrastResult {
  ratio: number;
  passesNormal: boolean;
  passesLarge: boolean;
  warning: boolean;
  ratioString: string;
}

export function checkWcagContrast(
  textColor: string,
  backgroundColor: string,
  isLargeText = false
): WcagContrastResult {
  const ratio = calculateContrastRatio(textColor, backgroundColor);
  const passesNormal = ratio >= 4.5;
  const passesLarge = ratio >= 3.0;
  const warning = isLargeText ? !passesLarge : !passesNormal;

  return {
    ratio,
    passesNormal,
    passesLarge,
    warning,
    ratioString: `${ratio}:1`,
  };
}
