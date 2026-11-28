'use client';
import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { gradientUtility, shadowUtility, parseGradient, parseShadow, gradientPattern, shadowPattern, scopedUtilities, type Gradient, type Shadow } from '@/lib/slightnudge/appearance-values';
import {
  SURFACE_STYLE_PRESETS,
  HOVER_MOTION_PRESETS,
  type SurfaceStylePreset,
} from '@/lib/slightnudge/surface-presets';
import styles from './appearance-controls.module.css';

const initialGradient: Gradient = { angle:135, stops:[{color:'#176b55',position:0},{color:'#5ba5c8',position:100}] };
const initialShadow: Shadow = {x:0,y:8,blur:24,spread:0,color:'#00000026'};
const presets: Record<string,Shadow> = {soft:{x:0,y:2,blur:8,spread:0,color:'#00000014'},medium:initialShadow,strong:{x:0,y:16,blur:48,spread:-8,color:'#00000040'}};

const OPACITY_STEPS: Record<string, number> = {
  'opacity-0': 0, 'opacity-5': 5, 'opacity-10': 10, 'opacity-15': 15, 'opacity-20': 20,
  'opacity-25': 25, 'opacity-30': 30, 'opacity-40': 40, 'opacity-50': 50, 'opacity-60': 60,
  'opacity-70': 70, 'opacity-75': 75, 'opacity-80': 80, 'opacity-85': 85, 'opacity-90': 90,
  'opacity-95': 95, 'opacity-100': 100,
};

function parseOpacityPercent(tokens: string[], computedOpacity?: string): number {
  const tok = [...tokens].reverse().find(t => /^opacity-(?:\d{1,3}|\[[^\]]+\])$/.test(t));
  if (tok) {
    if (OPACITY_STEPS[tok] !== undefined) return OPACITY_STEPS[tok];
    const numMatch = tok.match(/^opacity-\[(\d+(?:\.\d+)?)(%)?\]$/);
    if (numMatch) {
      const val = Number(numMatch[1]);
      return numMatch[2] ? Math.round(val) : (val <= 1 ? Math.round(val * 100) : Math.round(val));
    }
    const rawNum = Number(tok.replace('opacity-', ''));
    if (Number.isFinite(rawNum)) return Math.min(100, Math.max(0, rawNum));
  }
  const comp = Number(computedOpacity);
  return Number.isFinite(comp) ? Math.round(comp * 100) : 100;
}

export function AppearanceControls({
  classes,
  computed,
  scope,
  disabled,
  disabledReason,
  defaultOpen = false,
  onChange,
  onApplyPreset,
}: {
  classes: string;
  computed: Record<string, string>;
  scope: string;
  disabled: boolean;
  disabledReason?: string;
  defaultOpen?: boolean;
  onChange(property: string, value: string): void;
  onApplyPreset?: (preset: { id: string; label: string; tag?: string; description: string; changes: Array<{ property: string; value: string }> }) => void;
}){
  const interaction=['hover','focus','focus-visible','active'].includes(scope),locked=disabled||interaction;
  const lockedReason = interaction ? 'Choose Default state or a responsive breakpoint to edit effects.' : (disabledReason || 'Effects cannot be edited on this selection.');
  const tokens=scopedUtilities(classes,scope),gradientToken=tokens.find(token=>!!parseGradient(token)),shadowToken=tokens.find(token=>!!parseShadow(token));
  const [gradient,setGradient]=useState<Gradient>(initialGradient),[shadow,setShadow]=useState<Shadow>(initialShadow),[error,setError]=useState('');
  const currentOpacity = parseOpacityPercent(tokens, computed.opacity);
  const [opacityDraft, setOpacityDraft] = useState(currentOpacity);
  useEffect(() => { setOpacityDraft(currentOpacity); }, [currentOpacity, scope]);
  useEffect(()=>{setGradient(gradientToken?parseGradient(gradientToken)!:initialGradient);setError('');},[gradientToken,scope]);
  useEffect(()=>{setShadow(shadowToken?parseShadow(shadowToken)!:initialShadow);setError('');},[shadowToken,scope]);
  let swatch='none';try{swatch=gradientUtility(gradient).slice(4,-1).replaceAll('_',' ');}catch{}
  const apply=(property:string,value:()=>string)=>{try{const token=value();setError('');onChange(property,token);}catch(error){setError(error instanceof Error?error.message:'Check these values.');}};
  const field=(label:string,value:number,min:number,max:number,onValue:(value:number)=>void)=><label className={styles.field}><span>{label.replace(/^(Shadow|Gradient) /,'').replace(/^./,character=>character.toUpperCase())}</span><input aria-label={label} type="number" step={1} min={min} max={max} value={Number.isNaN(value)?'':value} disabled={locked} onChange={event=>onValue(event.target.value===''?NaN:Number(event.target.value))}/></label>;

  const blurToken = [...tokens].reverse().find(t => /^blur(?:-(?:none|sm|md|lg|xl|2xl|3xl|\[[^\]]+\]))?$/.test(t)) || '';
  const backdropBlurToken = [...tokens].reverse().find(t => /^backdrop-blur(?:-(?:none|sm|md|lg|xl|2xl|3xl|\[[^\]]+\]))?$/.test(t)) || '';
  const scaleToken = [...tokens].reverse().find(t => /^scale-(?:\d{1,3}|\[[^\]]+\])$/.test(t)) || '';
  const rotateToken = [...tokens].reverse().find(t => /^-?rotate-(?:\d{1,3}|\[[^\]]+\])$/.test(t)) || '';
  const transProp = [...tokens].reverse().find(t => /^transition(?:-none|-all|-colors|-opacity|-shadow|-transform)?$/.test(t)) || '';
  const transDur = [...tokens].reverse().find(t => /^duration-(?:\d+|\[[^\]]+\])$/.test(t)) || '';
  const transEase = [...tokens].reverse().find(t => /^ease-(?:linear|in|out|in-out|\[[^\]]+\])$/.test(t)) || '';

  return <details open={defaultOpen} className={styles.section} style={defaultOpen ? { borderTop: 0, paddingTop: 0 } : undefined}>
    <summary><ChevronRight size={13} className={styles.chevron}/>Fill & effects</summary>
    <div className={styles.content}>
      <p className={styles.note}>{interaction?'Choose Default state or a responsive breakpoint to edit gradients/shadows. Hover motion, opacity & blur apply directly to this state.':`${scope?`${scope} override`:'All sizes'} · Preview now, Save to source when ready.`}</p>

      {/* 1-Click Surface / Hover Motion Presets */}
      {onApplyPreset && (
        <div className="space-y-1.5">
          <span className="block text-[10.5px] font-medium text-zinc-500">
            {interaction ? 'Hover Motion' : 'Surface Presets'}
          </span>
          <div className="grid grid-cols-2 gap-1">
            {(interaction ? HOVER_MOTION_PRESETS : SURFACE_STYLE_PRESETS).map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                title={preset.description}
                onClick={() => onApplyPreset(preset)}
                className="h-7 rounded-md border border-zinc-200 bg-white px-2 text-left text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-50 hover:border-zinc-300 disabled:opacity-40 truncate"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Opacity Slider */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600">
          <span>Opacity</span>
          <span className="font-mono text-[10px] text-zinc-500">{opacityDraft}%</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            aria-label="Opacity"
            type="range"
            min={0}
            max={100}
            step={5}
            disabled={disabled}
            value={opacityDraft}
            onChange={(e) => setOpacityDraft(Number(e.target.value))}
            onMouseUp={() => onChange('opacity', `opacity-${opacityDraft}`)}
            onTouchEnd={() => onChange('opacity', `opacity-${opacityDraft}`)}
            onKeyUp={() => onChange('opacity', `opacity-${opacityDraft}`)}
            className="h-1.5 flex-1 accent-emerald-600"
          />
          <input
            type="number"
            min={0}
            max={100}
            disabled={disabled}
            value={opacityDraft}
            onChange={(e) => setOpacityDraft(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
            onBlur={() => onChange('opacity', OPACITY_STEPS[`opacity-${opacityDraft}`] !== undefined ? `opacity-${opacityDraft}` : `opacity-[${opacityDraft}%]`)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            className="h-6 w-14 rounded border border-zinc-200 bg-white px-1 text-center font-mono text-[10.5px] text-zinc-800"
          />
        </div>
      </div>

      {/* Layer Blur & Backdrop Glass */}
      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-1 text-[10.5px] font-medium text-zinc-600">
          <span>Layer Blur</span>
          <select
            aria-label="Layer Blur"
            disabled={disabled}
            value={blurToken}
            onChange={(e) => onChange('blur', e.target.value)}
            className="h-7 w-full rounded-md border border-zinc-200 bg-white px-1.5 text-[11px] text-zinc-800"
          >
            <option value="" disabled>Auto / none</option>
            <option value="blur-none">None (0px)</option>
            <option value="blur-sm">Subtle (4px)</option>
            <option value="blur">Base (8px)</option>
            <option value="blur-md">Medium (12px)</option>
            <option value="blur-lg">Large (16px)</option>
            <option value="blur-xl">XL (24px)</option>
          </select>
        </label>
        <label className="space-y-1 text-[10.5px] font-medium text-zinc-600">
          <span>Backdrop Glass</span>
          <select
            aria-label="Backdrop Blur"
            disabled={disabled}
            value={backdropBlurToken}
            onChange={(e) => onChange('backdropBlur', e.target.value)}
            className="h-7 w-full rounded-md border border-zinc-200 bg-white px-1.5 text-[11px] text-zinc-800"
          >
            <option value="" disabled>None</option>
            <option value="backdrop-blur-none">None</option>
            <option value="backdrop-blur-sm">Subtle (4px)</option>
            <option value="backdrop-blur-md">Frosted (12px)</option>
            <option value="backdrop-blur-lg">Glass (16px)</option>
            <option value="backdrop-blur-xl">Apple Glass (24px)</option>
            <option value="backdrop-blur-2xl">Deep (40px)</option>
          </select>
        </label>
      </div>

      {/* Transform: Scale & Rotate */}
      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-1 text-[10.5px] font-medium text-zinc-600">
          <span>Scale</span>
          <select
            aria-label="Transform Scale"
            disabled={disabled}
            value={scaleToken}
            onChange={(e) => onChange('scale', e.target.value)}
            className="h-7 w-full rounded-md border border-zinc-200 bg-white px-1.5 text-[11px] text-zinc-800"
          >
            <option value="" disabled>100% (1.0)</option>
            <option value="scale-90">90%</option>
            <option value="scale-95">95%</option>
            <option value="scale-100">100%</option>
            <option value="scale-102">102%</option>
            <option value="scale-105">105%</option>
            <option value="scale-110">110%</option>
          </select>
        </label>
        <label className="space-y-1 text-[10.5px] font-medium text-zinc-600">
          <span>Rotate</span>
          <select
            aria-label="Transform Rotate"
            disabled={disabled}
            value={rotateToken}
            onChange={(e) => onChange('rotate', e.target.value)}
            className="h-7 w-full rounded-md border border-zinc-200 bg-white px-1.5 text-[11px] text-zinc-800"
          >
            <option value="" disabled>0°</option>
            <option value="-rotate-6">-6°</option>
            <option value="-rotate-3">-3°</option>
            <option value="-rotate-1">-1°</option>
            <option value="rotate-0">0°</option>
            <option value="rotate-1">1°</option>
            <option value="rotate-3">3°</option>
            <option value="rotate-6">6°</option>
            <option value="rotate-45">45°</option>
          </select>
        </label>
      </div>

      <details className={styles.group}><summary><ChevronRight size={13} className={styles.chevron}/>Gradient <span>{gradientToken?'Linear':tokens.some(token=>gradientPattern.test(token)&&token!=='bg-none')?'Source gradient':computed.backgroundImage&&computed.backgroundImage!=='none'?'Computed fill':'None'}</span></summary>
        <p className={styles.note}>Set a linear gradient with 2–4 stops. Replaces the gradient in this scope; keeps the solid fill.</p>
        <div aria-label="Gradient swatch" className={styles.swatch} style={{backgroundImage:swatch}}/>
        {field('Gradient angle',gradient.angle,0,360,angle=>setGradient(previous=>({...previous,angle})))}
        {gradient.stops.map((stop,index)=><div className={styles.stop} key={index}>
          <label className={styles.color}><input type="color" aria-label={`Gradient stop ${index+1} picker`} value={/^#[a-f0-9]{6}/i.test(stop.color)?stop.color.slice(0,7):'#000000'} disabled={locked} onChange={event=>setGradient(previous=>({...previous,stops:previous.stops.map((value,i)=>i===index?{...value,color:event.target.value+(value.color.length===9?value.color.slice(7):'')}:value)}))}/><input aria-label={`Gradient stop ${index+1} color`} value={stop.color} maxLength={9} disabled={locked} onChange={event=>setGradient(previous=>({...previous,stops:previous.stops.map((value,i)=>i===index?{...value,color:event.target.value}:value)}))}/></label>
          <input aria-label={`Gradient stop ${index+1} position`} type="number" min={0} max={100} step={1} value={Number.isNaN(stop.position)?'':stop.position} disabled={locked} onChange={event=>setGradient(previous=>({...previous,stops:previous.stops.map((value,i)=>i===index?{...value,position:event.target.value===''?NaN:Number(event.target.value)}:value)}))}/><span>%</span>
          {gradient.stops.length>2&&<button type="button" aria-label={`Remove gradient stop ${index+1}`} disabled={locked} onClick={()=>setGradient(previous=>({...previous,stops:previous.stops.filter((_,i)=>i!==index)}))}>×</button>}
        </div>)}
        <div className={styles.actions}>{gradient.stops.length<4&&<button type="button" disabled={locked} onClick={()=>setGradient(previous=>({...previous,stops:[...previous.stops.slice(0,-1),{color:'#ffffff',position:Math.round((previous.stops.at(-2)!.position+previous.stops.at(-1)!.position)/2)},previous.stops.at(-1)!]}))}>Add stop</button>}<button type="button" disabled={locked} onClick={()=>apply('backgroundImage',()=>gradientUtility(gradient))}>Set gradient</button><button type="button" disabled={locked} onClick={()=>onChange('backgroundImage','bg-none')}>None</button></div>
      </details>

      <details className={styles.group}><summary><ChevronRight size={13} className={styles.chevron}/>Shadow <span>{tokens.includes('shadow-none')?'None':shadowToken?'Custom':tokens.some(token=>shadowPattern.test(token)&&token!=='shadow-none')?'Source shadow':computed.boxShadow&&computed.boxShadow!=='none'?'Computed shadow':'None'}</span></summary>
        <label className={styles.row}><span>Preset</span><select aria-label="Shadow preset" disabled={locked} title={locked ? lockedReason : undefined} defaultValue="" onChange={event=>{const preset=presets[event.target.value];if(preset){setShadow(preset);apply('boxShadow',()=>shadowUtility(preset));}else if(event.target.value==='none')onChange('boxShadow','shadow-none');event.currentTarget.value='';}}><option value="" disabled>Choose…</option><option value="none">None</option><option value="soft">Soft</option><option value="medium">Medium</option><option value="strong">Strong</option></select></label>
        <div className={styles.grid}>{field('Shadow X',shadow.x,-100,100,x=>setShadow(previous=>({...previous,x})))}{field('Shadow Y',shadow.y,-100,100,y=>setShadow(previous=>({...previous,y})))}{field('Shadow blur',shadow.blur,0,200,blur=>setShadow(previous=>({...previous,blur})))}{field('Shadow spread',shadow.spread,-100,100,spread=>setShadow(previous=>({...previous,spread})))}</div>
        <label className={styles.row}><span>Color</span><div className={styles.shadowColor}><input type="color" aria-label="Shadow color picker" value={/^#[a-f0-9]{6}/i.test(shadow.color)?shadow.color.slice(0,7):'#000000'} disabled={locked} onChange={event=>setShadow(previous=>({...previous,color:event.target.value+(previous.color.length===9?previous.color.slice(7):'')}))}/><input aria-label="Shadow color" value={shadow.color} maxLength={9} disabled={locked} onChange={event=>setShadow(previous=>({...previous,color:event.target.value}))}/></div></label>
        <p className={styles.note}>Hex colors accept an alpha channel: #00000026. Dimensions use px. Setting a shadow replaces its existing layers.</p>
        <div className={styles.actions}><button type="button" disabled={locked} onClick={()=>apply('boxShadow',()=>shadowUtility(shadow))}>Set shadow</button><button type="button" disabled={locked} onClick={()=>onChange('boxShadow','shadow-none')}>None</button></div>
      </details>

      {/* Motion & Transitions */}
      <details className={styles.group}><summary><ChevronRight size={13} className={styles.chevron}/>Transition <span>{transProp ? transProp.replace('transition-', '') : 'Default'}</span></summary>
        <div className="grid grid-cols-3 gap-1 pt-1">
          <select aria-label="Transition property" disabled={disabled} value={transProp} onChange={(e) => onChange('transitionProperty', e.target.value)} className="h-7 rounded border border-zinc-200 bg-white px-1 text-[10.5px]">
            <option value="" disabled>Property</option>
            <option value="transition-all">All</option>
            <option value="transition-colors">Colors</option>
            <option value="transition-transform">Transform</option>
            <option value="transition-opacity">Opacity</option>
            <option value="transition-shadow">Shadow</option>
            <option value="transition-none">None</option>
          </select>
          <select aria-label="Transition duration" disabled={disabled} value={transDur} onChange={(e) => onChange('transitionDuration', e.target.value)} className="h-7 rounded border border-zinc-200 bg-white px-1 text-[10.5px]">
            <option value="" disabled>Speed</option>
            <option value="duration-100">100ms</option>
            <option value="duration-150">150ms</option>
            <option value="duration-200">200ms</option>
            <option value="duration-300">300ms</option>
            <option value="duration-500">500ms</option>
          </select>
          <select aria-label="Transition easing" disabled={disabled} value={transEase} onChange={(e) => onChange('transitionTimingFunction', e.target.value)} className="h-7 rounded border border-zinc-200 bg-white px-1 text-[10.5px]">
            <option value="" disabled>Easing</option>
            <option value="ease-out">Ease out</option>
            <option value="ease-in-out">Smooth</option>
            <option value="ease-linear">Linear</option>
            <option value="ease-[cubic-bezier(0.22,1,0.36,1)]">Apple</option>
          </select>
        </div>
      </details>

      {error&&<p role="status" className={styles.error}>{error}</p>}
    </div>
  </details>;
}

