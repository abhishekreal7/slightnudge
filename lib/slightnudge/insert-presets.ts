export interface InsertableElementPreset {
  id: string;
  name: string;
  tag: string;
  desc: string;
  classes: string;
  text?: string;
  selfClosing?: boolean;
  children?: Array<{ tag: string; classes: string; text: string }>;
}

export const INSERTABLE_ELEMENT_PRESETS: readonly InsertableElementPreset[] = [
  {
    id: 'heading',
    name: 'Heading',
    tag: 'h2',
    desc: 'Section headline text',
    classes: 'text-2xl sm:text-3xl font-bold tracking-tight text-slate-900',
    text: 'Section Headline',
  },
  {
    id: 'paragraph',
    name: 'Paragraph',
    tag: 'p',
    desc: 'Body copy paragraph',
    classes: 'text-sm text-slate-600 leading-relaxed max-w-xl',
    text: 'Write supporting copy clearly here.',
  },
  {
    id: 'button',
    name: 'Pill Button',
    tag: 'button',
    desc: 'Rounded action button',
    classes: 'inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-emerald-600 text-white text-sm font-semibold cursor-pointer',
    text: 'Get Started',
  },
  {
    id: 'badge',
    name: 'Badge',
    tag: 'span',
    desc: 'Status or label pill',
    classes: 'inline-flex items-center px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium',
    text: 'New Feature',
  },
  {
    id: 'card',
    name: 'Card Container',
    tag: 'div',
    desc: 'Vertical padded card box',
    classes: 'flex flex-col gap-2 p-6 rounded-2xl bg-white border border-slate-200 shadow-sm',
    children: [
      { tag: 'h3', classes: 'text-lg font-semibold text-slate-900', text: 'Card Title' },
      { tag: 'p', classes: 'text-sm text-slate-600', text: 'Short supporting details inside this container.' },
    ],
  },
  {
    id: 'row',
    name: 'Flex Row',
    tag: 'div',
    desc: 'Horizontal flexible layout',
    classes: 'flex flex-wrap items-center gap-3',
    children: [
      { tag: 'span', classes: 'px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-medium', text: 'Item One' },
      { tag: 'span', classes: 'px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-medium', text: 'Item Two' },
    ],
  },
  {
    id: 'divider',
    name: 'Divider',
    tag: 'hr',
    desc: 'Horizontal hairline rule',
    classes: 'w-full border-t border-slate-200 my-4',
    selfClosing: true,
  },
];
