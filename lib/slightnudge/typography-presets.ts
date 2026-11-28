import type { EditableStyleProperty } from '@/lib/slightnudge/ast-nudger';

export type FontCategory = 'system' | 'sans' | 'serif' | 'display' | 'mono';

export interface FontOption {
  id: string;
  label: string;
  category: FontCategory;
  utility: string;
  previewCssFamily: string;
  googleFamily?: string;
  subtitle?: string;
}

export interface TextStylePreset {
  id: string;
  label: string;
  tag: string;
  description: string;
  fontUrl?: string;
  changes: Array<{ property: EditableStyleProperty; value: string }>;
}

const SYSTEM_FAMILIES = new Set([
  '-apple-system',
  'blinkmacsystemfont',
  'sf pro display',
  'sf pro text',
  'sf mono',
  'new york',
  'iowan old style',
  'segoe ui',
  'helvetica neue',
  'helvetica',
  'arial',
  'georgia',
  'times new roman',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'menlo',
  'monaco',
  'consolas',
  'sans-serif',
  'serif',
  'monospace',
  'system-ui',
]);

export const TYPOGRAPHY_FONT_OPTIONS: FontOption[] = [
  // Project / System Stacks (Apple ecosystem & native)
  {
    id: 'font-sans',
    label: 'Default Sans',
    category: 'system',
    utility: 'font-sans',
    previewCssFamily: 'var(--font-sans, ui-sans-serif, system-ui, sans-serif)',
    subtitle: 'Theme sans',
  },
  {
    id: 'font-serif',
    label: 'Default Serif',
    category: 'system',
    utility: 'font-serif',
    previewCssFamily: 'var(--font-serif, ui-serif, Georgia, serif)',
    subtitle: 'Theme serif',
  },
  {
    id: 'font-mono',
    label: 'Default Mono',
    category: 'system',
    utility: 'font-mono',
    previewCssFamily: 'var(--font-mono, ui-monospace, monospace)',
    subtitle: 'Theme mono',
  },
  {
    id: 'apple-sf-display',
    label: 'SF Pro Display',
    category: 'system',
    utility: "font-['SF_Pro_Display',-apple-system,BlinkMacSystemFont,sans-serif]",
    previewCssFamily: "'SF Pro Display', -apple-system, BlinkMacSystemFont, sans-serif",
    subtitle: 'Display sans',
  },
  {
    id: 'apple-sf-text',
    label: 'SF Pro Text',
    category: 'system',
    utility: "font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Text','Inter',sans-serif]",
    previewCssFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', sans-serif",
    googleFamily: 'Inter',
    subtitle: 'System UI sans',
  },
  {
    id: 'apple-new-york',
    label: 'New York',
    category: 'system',
    utility: "font-['New_York','Iowan_Old_Style',Georgia,serif]",
    previewCssFamily: "'New York', 'Iowan Old Style', Georgia, serif",
    subtitle: 'Editorial serif',
  },
  {
    id: 'apple-sf-mono',
    label: 'SF Mono',
    category: 'system',
    utility: "font-['SF_Mono',ui-monospace,Menlo,monospace]",
    previewCssFamily: "'SF Mono', ui-monospace, Menlo, monospace",
    subtitle: 'System mono',
  },

  // Top-Tier Product Sans (Notion, Linear, Vercel, Stripe)
  {
    id: 'inter',
    label: 'Inter',
    category: 'sans',
    utility: "font-['Inter',sans-serif]",
    previewCssFamily: "'Inter', sans-serif",
    googleFamily: 'Inter',
    subtitle: 'Notion / Linear',
  },
  {
    id: 'plus-jakarta-sans',
    label: 'Plus Jakarta Sans',
    category: 'sans',
    utility: "font-['Plus_Jakarta_Sans',sans-serif]",
    previewCssFamily: "'Plus Jakarta Sans', sans-serif",
    googleFamily: 'Plus Jakarta Sans',
    subtitle: 'Modern SaaS',
  },
  {
    id: 'dm-sans',
    label: 'DM Sans',
    category: 'sans',
    utility: "font-['DM_Sans',sans-serif]",
    previewCssFamily: "'DM Sans', sans-serif",
    googleFamily: 'DM Sans',
    subtitle: 'Crisp UI',
  },
  {
    id: 'manrope',
    label: 'Manrope',
    category: 'sans',
    utility: "font-['Manrope',sans-serif]",
    previewCssFamily: "'Manrope', sans-serif",
    googleFamily: 'Manrope',
    subtitle: 'Clean geometric',
  },
  {
    id: 'outfit',
    label: 'Outfit',
    category: 'sans',
    utility: "font-['Outfit',sans-serif]",
    previewCssFamily: "'Outfit', sans-serif",
    googleFamily: 'Outfit',
    subtitle: 'Rounded display',
  },
  {
    id: 'sora',
    label: 'Sora',
    category: 'sans',
    utility: "font-['Sora',sans-serif]",
    previewCssFamily: "'Sora', sans-serif",
    googleFamily: 'Sora',
    subtitle: 'Tech brand',
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    category: 'sans',
    utility: "font-['Space_Grotesk',sans-serif]",
    previewCssFamily: "'Space Grotesk', sans-serif",
    googleFamily: 'Space Grotesk',
    subtitle: 'Futuristic grid',
  },
  {
    id: 'poppins',
    label: 'Poppins',
    category: 'sans',
    utility: "font-['Poppins',sans-serif]",
    previewCssFamily: "'Poppins', sans-serif",
    googleFamily: 'Poppins',
    subtitle: 'Friendly sans',
  },

  // Editorial & Notion Serifs
  {
    id: 'instrument-serif',
    label: 'Instrument Serif',
    category: 'serif',
    utility: "font-['Instrument_Serif',Georgia,serif]",
    previewCssFamily: "'Instrument Serif', Georgia, serif",
    googleFamily: 'Instrument Serif',
    subtitle: 'Editorial hero',
  },
  {
    id: 'newsreader',
    label: 'Newsreader',
    category: 'serif',
    utility: "font-['Newsreader',Georgia,serif]",
    previewCssFamily: "'Newsreader', Georgia, serif",
    googleFamily: 'Newsreader',
    subtitle: 'Notion Serif',
  },
  {
    id: 'fraunces',
    label: 'Fraunces',
    category: 'serif',
    utility: "font-['Fraunces',Georgia,serif]",
    previewCssFamily: "'Fraunces', Georgia, serif",
    googleFamily: 'Fraunces',
    subtitle: 'Soft variable serif',
  },
  {
    id: 'playfair-display',
    label: 'Playfair Display',
    category: 'serif',
    utility: "font-['Playfair_Display',Georgia,serif]",
    previewCssFamily: "'Playfair Display', Georgia, serif",
    googleFamily: 'Playfair Display',
    subtitle: 'Classic luxury',
  },
  {
    id: 'lora',
    label: 'Lora',
    category: 'serif',
    utility: "font-['Lora',Georgia,serif]",
    previewCssFamily: "'Lora', Georgia, serif",
    googleFamily: 'Lora',
    subtitle: 'Refined prose',
  },
  {
    id: 'dm-serif-display',
    label: 'DM Serif Display',
    category: 'serif',
    utility: "font-['DM_Serif_Display',Georgia,serif]",
    previewCssFamily: "'DM Serif Display', Georgia, serif",
    googleFamily: 'DM Serif Display',
    subtitle: 'High contrast',
  },

  // Expressive & Bold Display
  {
    id: 'bricolage-grotesque',
    label: 'Bricolage Grotesque',
    category: 'display',
    utility: "font-['Bricolage_Grotesque',sans-serif]",
    previewCssFamily: "'Bricolage Grotesque', sans-serif",
    googleFamily: 'Bricolage Grotesque',
    subtitle: 'Playful character',
  },
  {
    id: 'syne',
    label: 'Syne',
    category: 'display',
    utility: "font-['Syne',sans-serif]",
    previewCssFamily: "'Syne', sans-serif",
    googleFamily: 'Syne',
    subtitle: 'Wide studio display',
  },
  {
    id: 'unbounded',
    label: 'Unbounded',
    category: 'display',
    utility: "font-['Unbounded',sans-serif]",
    previewCssFamily: "'Unbounded', sans-serif",
    googleFamily: 'Unbounded',
    subtitle: 'Brutalist wide',
  },
  {
    id: 'bebas-neue',
    label: 'Bebas Neue',
    category: 'display',
    utility: "font-['Bebas_Neue',sans-serif]",
    previewCssFamily: "'Bebas Neue', sans-serif",
    googleFamily: 'Bebas Neue',
    subtitle: 'Condensed poster',
  },

  // Technical & Monospace
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    category: 'mono',
    utility: "font-['JetBrains_Mono',monospace]",
    previewCssFamily: "'JetBrains Mono', monospace",
    googleFamily: 'JetBrains Mono',
    subtitle: 'Developer code',
  },
  {
    id: 'ibm-plex-mono',
    label: 'IBM Plex Mono',
    category: 'mono',
    utility: "font-['IBM_Plex_Mono',monospace]",
    previewCssFamily: "'IBM Plex Mono', monospace",
    googleFamily: 'IBM Plex Mono',
    subtitle: 'Swiss technical',
  },
  {
    id: 'fira-code',
    label: 'Fira Code',
    category: 'mono',
    utility: "font-['Fira_Code',monospace]",
    previewCssFamily: "'Fira Code', monospace",
    googleFamily: 'Fira Code',
    subtitle: 'Ligature mono',
  },
  {
    id: 'space-mono',
    label: 'Space Mono',
    category: 'mono',
    utility: "font-['Space_Mono',monospace]",
    previewCssFamily: "'Space Mono', monospace",
    googleFamily: 'Space Mono',
    subtitle: 'Retro terminal',
  },
];

export const TEXT_STYLE_PRESETS: TextStylePreset[] = [
  {
    id: 'apple-hero',
    label: 'Display',
    tag: 'Sans',
    description: 'Semibold · Tight tracking',
    changes: [
      { property: 'fontFamily', value: "font-['SF_Pro_Display',-apple-system,BlinkMacSystemFont,sans-serif]" },
      { property: 'fontWeight', value: 'font-semibold' },
      { property: 'letterSpacing', value: 'tracking-[-0.03em]' },
      { property: 'lineHeight', value: 'leading-[1.05]' },
      { property: 'textTransform', value: 'normal-case' },
    ],
  },
  {
    id: 'apple-body',
    label: 'Body',
    tag: 'Sans',
    description: 'Regular · Relaxed line height',
    fontUrl: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
    changes: [
      { property: 'fontFamily', value: "font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Text','Inter',sans-serif]" },
      { property: 'fontWeight', value: 'font-normal' },
      { property: 'letterSpacing', value: 'tracking-[-0.015em]' },
      { property: 'lineHeight', value: 'leading-[1.45]' },
      { property: 'textTransform', value: 'normal-case' },
    ],
  },
  {
    id: 'notion-clean',
    label: 'UI Text',
    tag: 'Inter',
    description: 'Inter · Medium',
    fontUrl: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap',
    changes: [
      { property: 'fontFamily', value: "font-['Inter',sans-serif]" },
      { property: 'fontWeight', value: 'font-medium' },
      { property: 'letterSpacing', value: 'tracking-[-0.02em]' },
      { property: 'lineHeight', value: 'leading-[1.3]' },
      { property: 'textTransform', value: 'normal-case' },
    ],
  },
  {
    id: 'notion-serif',
    label: 'Reading Serif',
    tag: 'Serif',
    description: 'Newsreader · Regular',
    fontUrl: 'https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,400..700;1,400&display=swap',
    changes: [
      { property: 'fontFamily', value: "font-['Newsreader',Georgia,serif]" },
      { property: 'fontWeight', value: 'font-normal' },
      { property: 'letterSpacing', value: 'tracking-[-0.015em]' },
      { property: 'lineHeight', value: 'leading-[1.45]' },
      { property: 'textTransform', value: 'normal-case' },
    ],
  },
  {
    id: 'linear-precision',
    label: 'Heading',
    tag: 'Sans',
    description: 'Plus Jakarta Sans · Semibold',
    fontUrl: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
    changes: [
      { property: 'fontFamily', value: "font-['Plus_Jakarta_Sans',sans-serif]" },
      { property: 'fontWeight', value: 'font-semibold' },
      { property: 'letterSpacing', value: 'tracking-[-0.03em]' },
      { property: 'lineHeight', value: 'leading-[1.1]' },
      { property: 'textTransform', value: 'normal-case' },
    ],
  },
  {
    id: 'magazine-serif',
    label: 'Serif Title',
    tag: 'Serif',
    description: 'Instrument Serif · Display',
    fontUrl: 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap',
    changes: [
      { property: 'fontFamily', value: "font-['Instrument_Serif',Georgia,serif]" },
      { property: 'fontWeight', value: 'font-normal' },
      { property: 'letterSpacing', value: 'tracking-[-0.02em]' },
      { property: 'lineHeight', value: 'leading-[1.05]' },
      { property: 'textTransform', value: 'normal-case' },
    ],
  },
  {
    id: 'mono-eyebrow',
    label: 'Mono Label',
    tag: 'Mono',
    description: 'JetBrains Mono · Uppercase',
    fontUrl: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap',
    changes: [
      { property: 'fontFamily', value: "font-['JetBrains_Mono',monospace]" },
      { property: 'fontWeight', value: 'font-medium' },
      { property: 'letterSpacing', value: 'tracking-widest' },
      { property: 'lineHeight', value: 'leading-tight' },
      { property: 'textTransform', value: 'uppercase' },
    ],
  },
  {
    id: 'studio-brutalist',
    label: 'Wide Display',
    tag: 'Display',
    description: 'Syne · Bold',
    fontUrl: 'https://fonts.googleapis.com/css2?family=Syne:wght@600;700;800&display=swap',
    changes: [
      { property: 'fontFamily', value: "font-['Syne',sans-serif]" },
      { property: 'fontWeight', value: 'font-bold' },
      { property: 'letterSpacing', value: 'tracking-[-0.035em]' },
      { property: 'lineHeight', value: 'leading-[1.02]' },
      { property: 'textTransform', value: 'normal-case' },
    ],
  },
];

export const SAFE_FONT_FAMILY_UTILITY_PATTERN =
  /^font-\[(?!\d+\])(?=[a-zA-Z_'"])[a-zA-Z0-9_,'"\-.]+\]$/;

export function isValidFontFamilyUtility(value: string): boolean {
  if (value === 'font-sans' || value === 'font-serif' || value === 'font-mono') return true;
  if (typeof value !== 'string' || value.length > 160) return false;
  if (/[:;{}()<>\\`]/.test(value)) return false;
  return SAFE_FONT_FAMILY_UTILITY_PATTERN.test(value);
}

export function customFontFamilyUtility(
  rawName: string,
  fallback: 'sans-serif' | 'serif' | 'monospace' = 'sans-serif'
): string | null {
  const cleaned = rawName.trim().replace(/['":;{}()<>\\`]/g, '').replace(/\s+/g, ' ');
  if (!cleaned || cleaned.length > 64 || !/[a-zA-Z]/.test(cleaned)) return null;
  const underscored = cleaned.replace(/\s+/g, '_');
  return `font-['${underscored}',${fallback}]`;
}

export function extractPrimaryFontName(utility: string): string | null {
  if (utility === 'font-sans' || utility === 'font-serif' || utility === 'font-mono') return null;
  const quoted = utility.match(/^font-\[[^[]*?'([^']+)'/);
  if (quoted?.[1]) return quoted[1].replace(/_/g, ' ');
  const inner = utility.match(/^font-\[([^\],]+)/);
  if (inner?.[1]) return inner[1].replace(/['"]/g, '').replace(/_/g, ' ');
  return null;
}

export function googleFontsStylesheetUrlForUtility(utility: string): string | null {
  const matchedOption = TYPOGRAPHY_FONT_OPTIONS.find(opt => opt.utility === utility);
  if (matchedOption) {
    if (!matchedOption.googleFamily) return null;
    const fam = encodeURIComponent(matchedOption.googleFamily).replace(/%20/g, '+');
    return `https://fonts.googleapis.com/css2?family=${fam}:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap`;
  }
  const primary = extractPrimaryFontName(utility);
  if (!primary) return null;
  if (SYSTEM_FAMILIES.has(primary.toLowerCase())) return null;
  const fam = encodeURIComponent(primary).replace(/%20/g, '+');
  return `https://fonts.googleapis.com/css2?family=${fam}:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap`;
}

export function formatFontFamilyLabel(tokenOrEmpty: string): string {
  if (!tokenOrEmpty) return 'Inherited';
  const preset = TYPOGRAPHY_FONT_OPTIONS.find(o => o.utility === tokenOrEmpty);
  if (preset) return preset.label;
  return extractPrimaryFontName(tokenOrEmpty) || tokenOrEmpty;
}
