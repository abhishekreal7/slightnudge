'use client';
import { ChevronRight } from 'lucide-react';
import { capabilitiesFor, type ElementCapabilities } from '@/lib/editor/capabilities';
import { scopedUtilities } from '@/lib/slightnudge/appearance-values';
import styles from './appearance-controls.module.css';

const controls = [
  ['minWidth','Minimum width',['min-w-0','min-w-full','min-w-min','min-w-max','min-w-fit'],['0 · allow shrinking','100%','Min content','Max content','Fit content']],
  ['maxWidth','Maximum width',['max-w-none','max-w-sm','max-w-md','max-w-lg','max-w-xl','max-w-2xl','max-w-4xl','max-w-6xl'],['No limit','Small','Medium','Large','Extra large','2× large','4× large','6× large']],
  ['minHeight','Minimum height',['min-h-0','min-h-full','min-h-screen'],['0','100% of parent','Viewport height']],
  ['flexGrow','Grow',['grow-0','grow'],['Off','Fill available space']],
  ['flexShrink','Shrink',['shrink-0','shrink'],['Off · preserve size','Allow shrinking']],
  ['alignSelf','Self alignment',['self-auto','self-start','self-center','self-end','self-stretch'],['Auto','Own height (Start)','Center','End','Equal row height (Stretch)']],
] as const;

const SIZE_FIELD_PREFIXES = [
  { property: 'minWidth', label: 'Min W', prefix: 'min-w', placeholder: '0 / 320px' },
  { property: 'maxWidth', label: 'Max W', prefix: 'max-w', placeholder: 'none / 720px' },
  { property: 'minHeight', label: 'Min H', prefix: 'min-h', placeholder: '0 / 400px' },
  { property: 'maxHeight', label: 'Max H', prefix: 'max-h', placeholder: 'none / 600px' },
] as const;

function parseConstraintValue(tokens: string[], prefix: string): string {
  const tok = [...tokens].reverse().find(t => t.startsWith(`${prefix}-`));
  if (!tok) return '';
  const body = tok.slice(prefix.length + 1);
  return body.startsWith('[') && body.endsWith(']') ? body.slice(1, -1) : body;
}

function normalizeCustomSize(prefix: string, raw: string): string | null {
  const val = raw.trim().toLowerCase();
  if (!val) return null;
  if (/^(auto|full|screen|min|max|fit|none|0|px)$/.test(val)) return `${prefix}-${val}`;
  if (/^\d+(?:\.\d+)?$/.test(val)) return `${prefix}-[${val}px]`;
  if (/^\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|dvh|svh|lvh|ch)$/.test(val)) return `${prefix}-[${val}]`;
  return null;
}

export function ConstraintControls({classes,computed,scope,disabled,capabilities,onChange}:{classes:string;computed:Record<string,string>;scope:string;disabled:boolean;capabilities?:ElementCapabilities;onChange(property:string,value:string):void}){
  const caps = capabilities ?? capabilitiesFor({ tag: 'div', classes, computed }, { activeBreakpoint: scope, activeVariant: scope, locked: disabled });
  const interaction = ['hover', 'focus', 'focus-visible', 'active'].includes(scope);
  const tokens = scopedUtilities(classes, scope);
  const positionVal = tokens.find(t => /^(static|relative|absolute|fixed|sticky)$/.test(t)) || '';
  const zIndexVal = tokens.find(t => /^z-(?:auto|0|10|20|30|40|50|\[\d+\])$/.test(t)) || '';
  const cursorVal = tokens.find(t => /^cursor-(?:auto|default|pointer|text|move|grab|not-allowed)$/.test(t)) || '';
  return <details className={styles.section}><summary><ChevronRight size={13} className={styles.chevron}/>Constraints</summary><div className={styles.content}>
    <p className={styles.note}>{interaction?'Choose Default state or a responsive breakpoint to edit constraints.':`${scope?`${scope} and larger sizes`:'All sizes, unless a breakpoint overrides them'}. Missing source values show the rendered value.`}</p>
    {controls.filter(([property]) => caps.inspector.controls[property].visible).map(([property,label,values,labels])=>{
      const status = caps.inspector.controls[property];
      const authored=values.filter(value=>tokens.includes(value));const value=authored.length===1?authored[0]:'';
      return <label key={property} className={styles.row} title={!status.enabled ? status.reason : undefined}><span>{label}</span><select aria-label={`Constraint ${label.toLowerCase()}`} value={value} disabled={disabled || !status.enabled} title={!status.enabled ? status.reason : undefined} onChange={event=>onChange(property,event.target.value)}>{!value&&<option value="" disabled>{authored.length>1?'Conflicting values':`Computed · ${computed[property]||'not set'}`}</option>}{values.map((value,index)=><option key={value} value={value}>{labels[index]}</option>)}</select></label>;
    })}

    {/* Exact Numeric Size Limits (px / % / rem / vw / vh) */}
    <div className="grid grid-cols-2 gap-1.5 pt-1">
      {SIZE_FIELD_PREFIXES.map(({ property, label, prefix, placeholder }) => {
        const cur = parseConstraintValue(tokens, prefix);
        return (
          <label key={property} className="space-y-0.5 text-[10px] font-medium text-zinc-600">
            <span>{label}</span>
            <input
              type="text"
              disabled={disabled || interaction}
              defaultValue={cur}
              key={`${property}:${cur}`}
              placeholder={placeholder}
              onBlur={(e) => {
                if (e.target.value === cur) return;
                const util = normalizeCustomSize(prefix, e.target.value);
                if (util) onChange(property, util);
              }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              className="h-6 w-full rounded border border-zinc-200 bg-white px-1.5 font-mono text-[10.5px] text-zinc-800 outline-none focus:border-emerald-600"
            />
          </label>
        );
      })}
    </div>

    {/* Position, Z-Index & Cursor */}
    <div className="grid grid-cols-3 gap-1 pt-1">
      <select aria-label="Position" disabled={disabled || interaction} value={positionVal} onChange={(e) => onChange('position', e.target.value)} className="h-6 rounded border border-zinc-200 bg-white px-1 text-[10.5px] text-zinc-800">
        <option value="" disabled>Pos</option>
        <option value="static">Static</option>
        <option value="relative">Relative</option>
        <option value="sticky">Sticky</option>
        <option value="absolute">Absolute</option>
        <option value="fixed">Fixed</option>
      </select>
      <select aria-label="Z-Index" disabled={disabled || interaction} value={zIndexVal} onChange={(e) => onChange('zIndex', e.target.value)} className="h-6 rounded border border-zinc-200 bg-white px-1 text-[10.5px] text-zinc-800">
        <option value="" disabled>Z-Index</option>
        <option value="z-auto">Auto</option>
        <option value="z-0">0</option>
        <option value="z-10">10</option>
        <option value="z-20">20</option>
        <option value="z-30">30</option>
        <option value="z-50">50</option>
      </select>
      <select aria-label="Cursor" disabled={disabled || interaction} value={cursorVal} onChange={(e) => onChange('cursor', e.target.value)} className="h-6 rounded border border-zinc-200 bg-white px-1 text-[10.5px] text-zinc-800">
        <option value="" disabled>Cursor</option>
        <option value="cursor-auto">Auto</option>
        <option value="cursor-default">Default</option>
        <option value="cursor-pointer">Pointer</option>
        <option value="cursor-text">Text</option>
        <option value="cursor-grab">Grab</option>
      </select>
    </div>

    <p className={styles.note}>Percentages depend on the parent’s size. Grow and shrink appear for flex items. Existing custom constraints stay in source.</p>
  </div></details>;
}

