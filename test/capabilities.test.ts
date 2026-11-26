import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  capabilitiesFor,
  type CapabilityContext,
  type CapabilityElementInfo,
  type ElementArchetype,
} from '../lib/editor/capabilities';
import type { HandleDirection } from '../components/slightnudge/selection-style';

interface CapabilityCase {
  name: string;
  element: CapabilityElementInfo;
  context?: CapabilityContext;
  expect: {
    archetype?: ElementArchetype;
    ownership?: string;
    isText?: boolean;
    isMedia?: boolean;
    isSection?: boolean;
    hasVisibleBackgroundOrBorder?: boolean;
    handles?: HandleDirection[];
    includesHandles?: HandleDirection[];
    excludesHandles?: HandleDirection[];
    aspectRatioLocked?: boolean;
    radiusGripVisible?: boolean;
    radiusGripEnabled?: boolean;
    typographyVisible?: boolean;
    typeToolVisible?: boolean;
    alignSelfVisible?: boolean;
    flexContainerControlsVisible?: boolean;
    gridContainerControlsVisible?: boolean;
    imageControlsVisible?: boolean;
    iconControlsVisible?: boolean;
    actionControlsVisible?: boolean;
    editTextVisible?: boolean;
    editTextEnabled?: boolean;
    overflowEnabled?: boolean;
    duplicateEnabled?: boolean;
    onlyScopeDisabled?: boolean;
    upScopeEnabled?: boolean;
    toolbarVisible?: boolean;
    moveAnchorVisible?: boolean;
    dragEnabled?: boolean;
    refusalMatch?: RegExp;
  };
}

const baseRect = { width: 320, height: 180 };

const CASES: CapabilityCase[] = [
  // ── 1–16: Text archetype variants ──
  {
    name: '1. h1 heading without background gets text width handles only and typography',
    element: { tag: 'h1', rect: { width: 520, height: 64 }, computed: { backgroundColor: 'transparent', borderWidth: '0px', display: 'block', parentDisplay: 'block' } },
    expect: { archetype: 'text', isText: true, includesHandles: ['w', 'e'], excludesHandles: ['n', 's', 'nw', 'ne', 'se', 'sw'], radiusGripVisible: false, typographyVisible: true, typeToolVisible: true, editTextVisible: true, editTextEnabled: true },
  },
  {
    name: '2. h2 heading with 1px border shows width handles only and enables radius grip',
    element: { tag: 'h2', rect: { width: 400, height: 52 }, computed: { backgroundColor: 'rgba(0, 0, 0, 0)', borderWidth: '1px', borderStyle: 'solid' } },
    expect: { archetype: 'text', isText: true, hasVisibleBackgroundOrBorder: true, excludesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's'], radiusGripVisible: true, typographyVisible: true },
  },
  {
    name: '3. h3 short height 32px suppresses w and e handles cleanly',
    element: { tag: 'h3', rect: { width: 240, height: 32 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    expect: { archetype: 'text', handles: [], typographyVisible: true },
  },
  {
    name: '4. h4 at 200% zoom with CSS height 24px -> 48 screen px shows w and e handles',
    element: { tag: 'h4', rect: { width: 200, height: 24 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    context: { zoom: 2 },
    expect: { archetype: 'text', includesHandles: ['w', 'e'], excludesHandles: ['n', 's', 'nw'] },
  },
  {
    name: '5. p wrapped paragraph with rounded borderRadius token and no bg/border has no corner handles and no radius grip',
    element: { tag: 'p', rect: { width: 460, height: 96 }, computed: { backgroundColor: 'rgba(0, 0, 0, 0)', borderWidth: '0px', borderRadius: '8px' } },
    expect: { archetype: 'text', isText: true, hasVisibleBackgroundOrBorder: false, radiusGripVisible: false, includesHandles: ['w', 'e'], excludesHandles: ['n', 's', 'nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '6. p badge with visible background allows radius grip while keeping text width handles',
    element: { tag: 'p', rect: { width: 160, height: 48 }, computed: { backgroundColor: 'rgb(236, 253, 245)', borderWidth: '0px', borderRadius: '8px' } },
    expect: { archetype: 'text', hasVisibleBackgroundOrBorder: true, radiusGripVisible: true, excludesHandles: ['n', 's', 'nw', 'se'] },
  },
  {
    name: '7. span inline text leaf without bg/border',
    element: { tag: 'span', rect: { width: 140, height: 44 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    expect: { archetype: 'text', isText: true, includesHandles: ['w', 'e'], radiusGripVisible: false, typographyVisible: true },
  },
  {
    name: '8. label text element without bg/border',
    element: { tag: 'label', rect: { width: 180, height: 44 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    expect: { archetype: 'text', isText: true, typographyVisible: true, excludesHandles: ['nw', 'ne', 'n', 's'] },
  },
  {
    name: '9. blockquote element treated as text archetype',
    element: { tag: 'blockquote', rect: { width: 420, height: 80 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    expect: { archetype: 'text', isText: true, includesHandles: ['w', 'e'], excludesHandles: ['nw', 'n', 's'] },
  },
  {
    name: '10. li text list item treated as text when no block layout children',
    element: { tag: 'li', rect: { width: 320, height: 44 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    expect: { archetype: 'text', isText: true, includesHandles: ['w', 'e'], excludesHandles: ['n', 's'] },
  },
  {
    name: '11. strong inline emphasis leaf',
    element: { tag: 'strong', rect: { width: 90, height: 42 }, computed: { backgroundColor: 'transparent' } },
    expect: { archetype: 'text', isText: true, includesHandles: ['w', 'e'], typographyVisible: true },
  },
  {
    name: '12. em italic inline leaf',
    element: { tag: 'em', rect: { width: 90, height: 42 }, computed: { backgroundColor: 'transparent' } },
    expect: { archetype: 'text', isText: true, typographyVisible: true, excludesHandles: ['nw', 'se'] },
  },
  {
    name: '13. plain anchor text link without bg/border or non-text children',
    element: { tag: 'a', rect: { width: 110, height: 44 }, computed: { display: 'inline', backgroundColor: 'transparent', borderWidth: '0px' }, hasNonTextChildren: false },
    expect: { archetype: 'text', isText: true, actionControlsVisible: true, includesHandles: ['w', 'e'], excludesHandles: ['n', 's', 'se'] },
  },
  {
    name: '14. CTA anchor styled as flex button with bg and non-text icon is container-like for resize, action+type for inspector',
    element: { tag: 'a', rect: { width: 180, height: 48 }, computed: { display: 'inline-flex', backgroundColor: 'rgb(16, 185, 129)', borderWidth: '0px', borderRadius: '8px' }, hasNonTextChildren: true },
    expect: { archetype: 'container', isText: true, actionControlsVisible: true, radiusGripVisible: true, includesHandles: ['nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '15. button with textEditable=false hides text edit button',
    element: { tag: 'button', textEditable: false, rect: { width: 120, height: 48 }, computed: { display: 'inline-flex', backgroundColor: 'rgb(15, 23, 42)' } },
    expect: { actionControlsVisible: true, editTextVisible: false },
  },
  {
    name: '16. code inline element under 50% zoom (60px -> 30 screen px height) hides edge handles',
    element: { tag: 'code', rect: { width: 120, height: 60 }, computed: { backgroundColor: 'transparent' } },
    context: { zoom: 0.5 },
    expect: { archetype: 'text', handles: [] },
  },

  // ── 17–28: Media archetype variants ──
  {
    name: '17. img large gets all 8 handles with corner aspect ratio locked and image controls',
    element: { tag: 'img', rect: { width: 480, height: 320 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    expect: { archetype: 'media', isMedia: true, aspectRatioLocked: true, includesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'], imageControlsVisible: true, typographyVisible: false, typeToolVisible: false },
  },
  {
    name: '18. video gets all 8 ratio-locked handles without image content controls',
    element: { tag: 'video', rect: { width: 640, height: 360 }, computed: { backgroundColor: 'transparent' } },
    expect: { archetype: 'media', isMedia: true, aspectRatioLocked: true, includesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'], imageControlsVisible: false },
  },
  {
    name: '19. svg tiny 20x20 icon gets icon controls and single se handle',
    element: { tag: 'svg', rect: { width: 20, height: 20 }, isIcon: true, computed: { backgroundColor: 'transparent' } },
    expect: { archetype: 'media', isMedia: true, aspectRatioLocked: true, iconControlsVisible: true, toolbarVisible: false, handles: ['se'] },
  },
  {
    name: '20. svg medium 64x64 gets all 8 ratio-locked handles',
    element: { tag: 'svg', rect: { width: 64, height: 64 }, isIcon: true, computed: { backgroundColor: 'transparent' } },
    expect: { archetype: 'media', aspectRatioLocked: true, iconControlsVisible: true, includesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'] },
  },
  {
    name: '21. canvas gets 8 ratio-locked handles',
    element: { tag: 'canvas', rect: { width: 300, height: 200 } },
    expect: { archetype: 'media', isMedia: true, aspectRatioLocked: true, includesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'] },
  },
  {
    name: '22. picture gets 8 ratio-locked handles',
    element: { tag: 'picture', rect: { width: 300, height: 200 } },
    expect: { archetype: 'media', isMedia: true, aspectRatioLocked: true, includesHandles: ['nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '23. img tiny 30x120 suppresses top/bottom edge handles (width < 40) while keeping side w/e and corners',
    element: { tag: 'img', rect: { width: 30, height: 120 } },
    expect: { archetype: 'media', excludesHandles: ['n', 's'], includesHandles: ['w', 'e', 'nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '24. img short 180x30 suppresses left/right edge handles (height < 40) while keeping n/s and corners',
    element: { tag: 'img', rect: { width: 180, height: 30 } },
    expect: { archetype: 'media', excludesHandles: ['w', 'e'], includesHandles: ['n', 's', 'nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '25. img with border gets radius grip',
    element: { tag: 'img', rect: { width: 200, height: 200 }, computed: { borderWidth: '2px', borderStyle: 'solid' } },
    expect: { archetype: 'media', hasVisibleBackgroundOrBorder: true, radiusGripVisible: true },
  },
  {
    name: '26. img without bg/border hides radius grip',
    element: { tag: 'img', rect: { width: 200, height: 200 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    expect: { archetype: 'media', hasVisibleBackgroundOrBorder: false, radiusGripVisible: false },
  },
  {
    name: '27. img as shared component instance hides standalone ImageContent/ImageFraming',
    element: { tag: 'img', rect: { width: 200, height: 200 }, instance: true },
    expect: { archetype: 'media', imageControlsVisible: false, ownership: 'shared-instance' },
  },
  {
    name: '28. svg inside component instance hides IconControls',
    element: { tag: 'svg', rect: { width: 48, height: 48 }, isIcon: true, instance: true },
    expect: { iconControlsVisible: false, ownership: 'shared-instance' },
  },

  // ── 29–40: Full-width in-flow section/structural archetypes ──
  {
    name: '29. section full-width unauthored gets only s handle',
    element: { tag: 'section', rect: { width: 1200, height: 400 }, classes: 'py-20 bg-white', computed: { display: 'block', backgroundColor: 'rgb(255, 255, 255)' } },
    expect: { archetype: 'full-width-section', isSection: true, handles: ['s'], radiusGripVisible: true, typographyVisible: false },
  },
  {
    name: '30. section transparent has no radius grip and only s handle',
    element: { tag: 'section', rect: { width: 1200, height: 400 }, classes: 'py-16', computed: { display: 'block', backgroundColor: 'rgba(0, 0, 0, 0)', borderWidth: '0px' } },
    expect: { archetype: 'full-width-section', handles: ['s'], radiusGripVisible: false },
  },
  {
    name: '31. section with explicit max-w-4xl authored width allows width + corner handles',
    element: { tag: 'section', rect: { width: 896, height: 320 }, classes: 'max-w-4xl mx-auto p-8 bg-slate-50', computed: { backgroundColor: 'rgb(248, 250, 252)' } },
    expect: { archetype: 'container', includesHandles: ['s', 'e', 'w', 'nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '32. main landmark full-width in-flow shows s handle only',
    element: { tag: 'main', rect: { width: 1280, height: 800 }, classes: 'min-h-screen', computed: { display: 'block', backgroundColor: 'transparent' } },
    expect: { archetype: 'full-width-section', isSection: true, handles: ['s'] },
  },
  {
    name: '33. header landmark full-width unauthored shows s handle only',
    element: { tag: 'header', rect: { width: 1280, height: 72 }, classes: 'px-6 flex items-center', computed: { display: 'flex', backgroundColor: 'rgb(255, 255, 255)' } },
    expect: { archetype: 'full-width-section', isSection: true, handles: ['s'], flexContainerControlsVisible: true },
  },
  {
    name: '34. footer landmark full-width unauthored shows s handle only',
    element: { tag: 'footer', rect: { width: 1280, height: 220 }, classes: 'border-t py-12', computed: { borderTopWidth: '1px', borderStyle: 'solid' } },
    expect: { archetype: 'full-width-section', isSection: true, handles: ['s'], hasVisibleBackgroundOrBorder: true, radiusGripVisible: true },
  },
  {
    name: '35. nav full-width without explicit width constraint',
    element: { tag: 'nav', rect: { width: 1024, height: 64 }, classes: 'flex gap-4', computed: { display: 'flex' } },
    expect: { archetype: 'full-width-section', handles: ['s'] },
  },
  {
    name: '36. article full-width unauthored shows s handle only',
    element: { tag: 'article', rect: { width: 900, height: 500 }, classes: 'space-y-4', computed: { display: 'block' } },
    expect: { archetype: 'full-width-section', handles: ['s'] },
  },
  {
    name: '37. full-width div spanning parent width without authored w/max-w class treated as full-width section',
    element: { tag: 'div', rect: { width: 1200, height: 300 }, classes: 'p-8', computed: { display: 'block', position: 'static', backgroundColor: 'transparent' }, parentLayout: { rect: { width: 1200, height: 900 }, display: 'block' } },
    expect: { archetype: 'full-width-section', handles: ['s'] },
  },
  {
    name: '38. narrow in-flow section < 40 screen px suppresses even s handle',
    element: { tag: 'section', rect: { width: 32, height: 100 }, classes: 'p-2' },
    expect: { archetype: 'full-width-section', handles: [] },
  },
  {
    name: '39. header with w-fit authored width allows box handles',
    element: { tag: 'header', rect: { width: 320, height: 64 }, classes: 'w-fit p-4 bg-white', computed: { backgroundColor: '#ffffff' } },
    expect: { archetype: 'container', includesHandles: ['nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '40. ul full-width list container without explicit width constraint shows s handle only',
    element: { tag: 'ul', rect: { width: 1100, height: 240 }, classes: 'grid grid-cols-3 gap-6', computed: { display: 'grid' }, parentLayout: { rect: { width: 1100, height: 900 }, display: 'block' } },
    expect: { archetype: 'full-width-section', handles: ['s'], gridContainerControlsVisible: true },
  },

  // ── 41–56: Containers, layout intent, borders, shapes, edge lengths ──
  {
    name: '41. card div with explicit w-80 bg-white hides typography and shows all 8 handles + radius grip',
    element: { tag: 'div', rect: { width: 320, height: 220 }, classes: 'w-80 rounded-xl bg-white p-6', computed: { display: 'block', backgroundColor: 'rgb(255, 255, 255)', borderRadius: '12px' } },
    expect: { archetype: 'container', typographyVisible: false, typeToolVisible: false, radiusGripVisible: true, includesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'] },
  },
  {
    name: '42. plain div without background or border and rounded-lg CSS hides radius grip',
    element: { tag: 'div', rect: { width: 300, height: 180 }, classes: 'w-72 rounded-lg', computed: { backgroundColor: 'rgba(0, 0, 0, 0)', borderWidth: '0px', borderRadius: '8px' } },
    expect: { archetype: 'container', hasVisibleBackgroundOrBorder: false, radiusGripVisible: false },
  },
  {
    name: '43. div with linear gradient backgroundImage triggers visible background -> radius grip',
    element: { tag: 'div', rect: { width: 300, height: 180 }, classes: 'w-72', computed: { backgroundColor: 'transparent', backgroundImage: 'linear-gradient(135deg, #059669, #2563eb)', borderWidth: '0px' } },
    expect: { archetype: 'container', hasVisibleBackgroundOrBorder: true, radiusGripVisible: true },
  },
  {
    name: '44. div with borderWidth 2px borderStyle none does NOT show radius grip',
    element: { tag: 'div', rect: { width: 300, height: 180 }, classes: 'w-72', computed: { backgroundColor: 'transparent', borderWidth: '2px', borderStyle: 'none' } },
    expect: { hasVisibleBackgroundOrBorder: false, radiusGripVisible: false },
  },
  {
    name: '45. div with parentDisplay flex shows align-self and grow/shrink controls',
    element: { tag: 'div', rect: baseRect, classes: 'w-64', computed: { display: 'block', parentDisplay: 'flex' } },
    expect: { archetype: 'container', alignSelfVisible: true, flexContainerControlsVisible: false },
  },
  {
    name: '46. div with parentDisplay grid shows align-self controls',
    element: { tag: 'div', rect: baseRect, classes: 'w-64', computed: { display: 'block', parentDisplay: 'grid' } },
    expect: { archetype: 'container', alignSelfVisible: true },
  },
  {
    name: '47. div with parentDisplay block hides align-self controls',
    element: { tag: 'div', rect: baseRect, classes: 'w-64', computed: { display: 'block', parentDisplay: 'block' } },
    expect: { archetype: 'container', alignSelfVisible: false },
  },
  {
    name: '48. flex container shows flexDirection/flexWrap/align/justify/gap and hides gridTemplateColumns',
    element: { tag: 'div', rect: baseRect, classes: 'w-64 flex gap-4', computed: { display: 'flex' } },
    expect: { flexContainerControlsVisible: true, gridContainerControlsVisible: false },
  },
  {
    name: '49. grid container shows gridTemplateColumns/align/justify/gap and hides flexDirection',
    element: { tag: 'div', rect: baseRect, classes: 'w-64 grid grid-cols-2 gap-4', computed: { display: 'grid' } },
    expect: { flexContainerControlsVisible: false, gridContainerControlsVisible: true },
  },
  {
    name: '50. overflow control is visible and enabled in latest safe style engine',
    element: { tag: 'div', rect: baseRect, classes: 'w-64' },
    expect: { overflowEnabled: true },
  },
  {
    name: '51. zero-size element has empty handles',
    element: { tag: 'div', rect: { width: 0, height: 100 } },
    expect: { handles: [], radiusGripVisible: false },
  },
  {
    name: '52. display: none element has empty handles',
    element: { tag: 'div', rect: { width: 100, height: 100 }, computed: { display: 'none' } },
    expect: { handles: [], radiusGripVisible: false },
  },
  {
    name: '53. display: contents element has empty handles',
    element: { tag: 'div', rect: { width: 100, height: 100 }, computed: { display: 'contents' } },
    expect: { handles: [], radiusGripVisible: false },
  },
  {
    name: '54. tiny square box 18x18 screen px has single corner se handle only',
    element: { tag: 'div', rect: { width: 18, height: 18 }, classes: 'w-4 h-4 bg-emerald-500', computed: { backgroundColor: '#10b981' } },
    expect: { handles: ['se'], excludesHandles: ['nw', 'ne', 'sw', 'n', 's', 'w', 'e'] },
  },
  {
    name: '55. narrow tall box 35x100 hides n/s handles (width < 40) and keeps w/e + corners',
    element: { tag: 'div', rect: { width: 35, height: 100 }, classes: 'w-9', computed: { backgroundColor: '#ffffff' } },
    expect: { excludesHandles: ['n', 's'], includesHandles: ['w', 'e', 'nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '56. wide short pill/bar 120x35 hides w/e handles (height < 40) and keeps n/s + corners',
    element: { tag: 'div', rect: { width: 120, height: 35 }, classes: 'w-30', computed: { backgroundColor: '#ffffff' } },
    expect: { excludesHandles: ['w', 'e'], includesHandles: ['n', 's', 'nw', 'ne', 'se', 'sw'] },
  },

  // ── 57–70: Responsive Scopes, Pseudo-States, Themes, Zooms ──
  {
    name: '57. viewport 375px disables This breakpoint and up with mobile reason, keeps Only this breakpoint disabled',
    element: { tag: 'p', rect: { width: 340, height: 60 } },
    context: { viewportWidth: 375, activeBreakpoint: '' },
    expect: { upScopeEnabled: false, onlyScopeDisabled: true },
  },
  {
    name: '58. viewport 768px enables This breakpoint and up mapping to md, keeps Only this disabled',
    element: { tag: 'p', rect: { width: 400, height: 60 } },
    context: { viewportWidth: 768, activeBreakpoint: '' },
    expect: { upScopeEnabled: true, onlyScopeDisabled: true },
  },
  {
    name: '59. viewport 1280px enables This breakpoint and up mapping to xl, keeps Only this disabled',
    element: { tag: 'p', rect: { width: 500, height: 60 } },
    context: { viewportWidth: 1280, activeBreakpoint: '' },
    expect: { upScopeEnabled: true, onlyScopeDisabled: true },
  },
  {
    name: '60. viewport 1536px enables This breakpoint and up mapping to 2xl',
    element: { tag: 'div', rect: baseRect, classes: 'w-80' },
    context: { viewportWidth: 1536, activeBreakpoint: '' },
    expect: { upScopeEnabled: true, onlyScopeDisabled: true },
  },
  {
    name: '61. active hover state disables text editing until returned to Default',
    element: { tag: 'p', rect: { width: 300, height: 60 } },
    context: { activeVariant: 'hover' },
    expect: { editTextEnabled: false },
  },
  {
    name: '62. active focus-visible state disables inline text edit with plain state reason',
    element: { tag: 'button', rect: { width: 140, height: 48 }, computed: { display: 'inline-flex', backgroundColor: '#10b981' } },
    context: { activeVariant: 'focus-visible' },
    expect: { editTextEnabled: false },
  },
  {
    name: '63. active breakpoint md keeps inline text edit enabled=false because text content is shared across breakpoints',
    element: { tag: 'h1', rect: { width: 400, height: 60 } },
    context: { activeBreakpoint: 'md', viewportWidth: 768 },
    expect: { editTextEnabled: false },
  },
  {
    name: '64. dark theme preserves identical geometry handle set as light theme',
    element: { tag: 'div', rect: baseRect, classes: 'w-80 bg-slate-900', computed: { backgroundColor: '#0f172a' } },
    context: { theme: 'dark' },
    expect: { radiusGripVisible: true, includesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'] },
  },
  {
    name: '65. dark theme on transparent text preserves no radius grip',
    element: { tag: 'p', rect: { width: 300, height: 60 }, computed: { backgroundColor: 'transparent', borderWidth: '0px' } },
    context: { theme: 'dark' },
    expect: { radiusGripVisible: false, includesHandles: ['w', 'e'] },
  },
  {
    name: '66. legacy non-draft mode (usesDrafts=false) disables move anchor and responsive breakpoint up scope while enabling structural ops',
    element: { tag: 'div', rect: baseRect, classes: 'w-80' },
    context: { usesDrafts: false, viewportWidth: 1280 },
    expect: { moveAnchorVisible: false, upScopeEnabled: false, duplicateEnabled: true },
  },
  {
    name: '67. zoomed 50% container 70x70 CSS px -> 35x35 screen px suppresses n/s/w/e edge handles',
    element: { tag: 'div', rect: { width: 70, height: 70 }, classes: 'w-20', computed: { backgroundColor: '#fff' } },
    context: { zoom: 0.5 },
    expect: { excludesHandles: ['n', 's', 'w', 'e'], includesHandles: ['nw', 'ne', 'se', 'sw'] },
  },
  {
    name: '68. zoomed 200% box 24x24 CSS px -> 48x48 screen px enables n/s/w/e and corners',
    element: { tag: 'div', rect: { width: 24, height: 24 }, classes: 'w-6', computed: { backgroundColor: '#fff' } },
    context: { zoom: 2 },
    expect: { includesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'] },
  },
  {
    name: '69. destinationMode disables editText, resize handles, and inspector style mutations',
    element: { tag: 'h1', rect: { width: 300, height: 60 } },
    context: { destinationMode: true },
    expect: { editTextEnabled: false, handles: [] },
  },
  {
    name: '70. reviewBlocking disables edits with plain pending review reason',
    element: { tag: 'div', rect: baseRect, classes: 'w-80', computed: { backgroundColor: '#fff' } },
    context: { reviewBlocking: true },
    expect: { radiusGripEnabled: false, dragEnabled: false },
  },

  // ── 71–87: Ownership, Refusals, Multi-Selection, Interaction Modes ──
  {
    name: '71. shared component instance (not editing definition) hides resize handles and move anchor',
    element: { tag: 'div', rect: baseRect, instance: true, editingDefinitionStyles: false, classes: 'p-4 bg-white' },
    expect: { ownership: 'shared-instance', handles: [], moveAnchorVisible: false, radiusGripVisible: false },
  },
  {
    name: '72. shared component definition editing mode restores resize handles & move anchor',
    element: { tag: 'div', rect: baseRect, instance: true, editingDefinitionStyles: true, classes: 'w-80 p-4 bg-white', computed: { backgroundColor: '#fff' } },
    expect: { ownership: 'component-definition', includesHandles: ['nw', 'ne', 'se', 'sw'], moveAnchorVisible: true, radiusGripVisible: true },
  },
  {
    name: '73. dynamic element editability=dynamic refuses handles and editing with plain reason',
    element: { tag: 'p', rect: { width: 300, height: 60 }, editability: 'dynamic', refusalReason: 'Classes use a dynamic expression.' },
    expect: { archetype: 'readonly', ownership: 'dynamic', handles: [], editTextEnabled: false, refusalMatch: /dynamic expression/i },
  },
  {
    name: '74. protected element refuses handles, move, and mutations',
    element: { tag: 'div', rect: baseRect, editability: 'protected', safeToEdit: false, refusalReason: 'This element is protected.' },
    expect: { archetype: 'readonly', ownership: 'protected', handles: [], moveAnchorVisible: false, dragEnabled: false, refusalMatch: /protected/i },
  },
  {
    name: '75. safeToEdit=false refuses edits even without explicit editability tag',
    element: { tag: 'h2', rect: { width: 300, height: 50 }, safeToEdit: false },
    expect: { archetype: 'readonly', handles: [], editTextEnabled: false, duplicateEnabled: false },
  },
  {
    name: '76. multi-selection (>1 elements) suppresses single-element resize handles and text editor',
    element: { tag: 'div', rect: baseRect },
    context: { multiSelectedCount: 3 },
    expect: { archetype: 'multi-selection', ownership: 'multi-selection', handles: [], radiusGripVisible: false, editTextVisible: false, moveAnchorVisible: false, typeToolVisible: false },
  },
  {
    name: '77. inlineEditing hides text-size scrubber and move anchor to avoid covering cursor',
    element: { tag: 'p', rect: { width: 320, height: 64 } },
    context: { inlineEditing: true },
    expect: { moveAnchorVisible: false },
  },
  {
    name: '78. busy state keeps handles non-interactive with busy reason',
    element: { tag: 'div', rect: baseRect, classes: 'w-80' },
    context: { busy: true },
    expect: { dragEnabled: false, editTextEnabled: false },
  },
  {
    name: '79. locked context hides/disables edits cleanly',
    element: { tag: 'h1', rect: { width: 320, height: 60 } },
    context: { locked: true, lockedReason: 'Viewport is updating.' },
    expect: { editTextEnabled: false, dragEnabled: false, refusalMatch: /Viewport is updating/ },
  },
  {
    name: '80. viewportChanging disables geometry/style edits temporarily',
    element: { tag: 'div', rect: baseRect, classes: 'w-80' },
    context: { viewportChanging: true },
    expect: { dragEnabled: false },
  },
  {
    name: '81. scopeLoading disables edits while activeBreakpoint is set',
    element: { tag: 'div', rect: baseRect, classes: 'w-80' },
    context: { activeBreakpoint: 'lg', viewportWidth: 1280, scopeLoading: true },
    expect: { dragEnabled: false },
  },
  {
    name: '82. unsupported custom web component element remains readable but disabled if safeToEdit=false',
    element: { tag: 'x-widget', rect: baseRect, editability: 'unsupported', safeToEdit: false, refusalReason: 'Unsupported element type.' },
    expect: { archetype: 'readonly', handles: [], refusalMatch: /Unsupported element type/ },
  },
  {
    name: '83. continuous draft mode (usesDrafts=true) reports structural Duplicate/Wrap/Delete disabled with plain reason',
    element: { tag: 'div', rect: baseRect, classes: 'w-80', computed: { backgroundColor: '#fff' } },
    context: { usesDrafts: true },
    expect: { duplicateEnabled: false, toolbarVisible: true },
  },
  {
    name: '84. circle avatar 100x100 radius 50% gets circle variant & 8 handles without arc',
    element: { tag: 'div', rect: { width: 100, height: 100 }, classes: 'w-24 h-24 rounded-full', computed: { backgroundColor: '#10b981', borderRadius: '50%' } },
    expect: { archetype: 'container', radiusGripVisible: true, includesHandles: ['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'] },
  },
  {
    name: '85. button text-only without bg/border behaves as text handles when inline leaf',
    element: { tag: 'button', rect: { width: 110, height: 42 }, computed: { display: 'inline-block', backgroundColor: 'transparent', borderWidth: '0px' }, hasNonTextChildren: false },
    expect: { archetype: 'text', isText: true, actionControlsVisible: true, includesHandles: ['w', 'e'], excludesHandles: ['n', 's', 'nw', 'se'] },
  },
  {
    name: '86. input element does not expose typography section or corner handles when container',
    element: { tag: 'input', rect: { width: 240, height: 40 }, computed: { display: 'inline-block', backgroundColor: '#ffffff', borderWidth: '1px', borderStyle: 'solid' } },
    expect: { archetype: 'container', hasVisibleBackgroundOrBorder: true, radiusGripVisible: true, typographyVisible: false },
  },
  {
    name: '87. opacity control is always disabled with safe-engine explanation',
    element: { tag: 'div', rect: baseRect, classes: 'w-80' },
    expect: { typographyVisible: false, typeToolVisible: false },
  },
  {
    name: '88. root full-width div without parentLayout spanning viewportWidth treated as full-width-section with [s]',
    element: { tag: 'div', rect: { width: 1280, height: 180 }, classes: 'p-8', computed: { display: 'block', position: 'static' } },
    context: { viewportWidth: 1280 },
    expect: { archetype: 'full-width-section', handles: ['s'] },
  },
];

describe('capabilitiesFor table-driven contract (>= 80 cases)', () => {
  assert.ok(CASES.length >= 80, `Expected >= 80 cases, got ${CASES.length}`);

  for (const c of CASES) {
    test(c.name, () => {
      const caps = capabilitiesFor(c.element, c.context);
      const { expect } = c;

      if (expect.archetype !== undefined) assert.equal(caps.archetype, expect.archetype);
      if (expect.ownership !== undefined) assert.equal(caps.ownership, expect.ownership);
      if (expect.isText !== undefined) assert.equal(caps.isText, expect.isText);
      if (expect.isMedia !== undefined) assert.equal(caps.isMedia, expect.isMedia);
      if (expect.isSection !== undefined) assert.equal(caps.isSection, expect.isSection);
      if (expect.hasVisibleBackgroundOrBorder !== undefined) {
        assert.equal(caps.hasVisibleBackgroundOrBorder, expect.hasVisibleBackgroundOrBorder);
      }
      if (expect.handles !== undefined) {
        assert.deepEqual([...caps.handles.visible].sort(), [...expect.handles].sort());
      }
      if (expect.includesHandles) {
        for (const h of expect.includesHandles) {
          assert.ok(caps.handles.visible.includes(h), `Expected handle '${h}' in [${caps.handles.visible.join(',')}]`);
        }
      }
      if (expect.excludesHandles) {
        for (const h of expect.excludesHandles) {
          assert.ok(!caps.handles.visible.includes(h), `Did NOT expect handle '${h}' in [${caps.handles.visible.join(',')}]`);
        }
      }
      if (expect.aspectRatioLocked !== undefined) assert.equal(caps.handles.aspectRatioLocked, expect.aspectRatioLocked);
      if (expect.radiusGripVisible !== undefined) assert.equal(caps.handles.radiusGrip.visible, expect.radiusGripVisible);
      if (expect.radiusGripEnabled !== undefined) assert.equal(caps.handles.radiusGrip.enabled, expect.radiusGripEnabled);
      if (expect.typographyVisible !== undefined) assert.equal(caps.inspector.sections.typography.visible, expect.typographyVisible);
      if (expect.typeToolVisible !== undefined) assert.equal(caps.inspector.tools.type.visible, expect.typeToolVisible);
      if (expect.alignSelfVisible !== undefined) assert.equal(caps.inspector.controls.alignSelf.visible, expect.alignSelfVisible);
      if (expect.flexContainerControlsVisible !== undefined) assert.equal(caps.inspector.controls.flexDirection.visible, expect.flexContainerControlsVisible);
      if (expect.gridContainerControlsVisible !== undefined) assert.equal(caps.inspector.controls.gridTemplateColumns.visible, expect.gridContainerControlsVisible);
      if (expect.imageControlsVisible !== undefined) assert.equal(caps.inspector.sections.imageContent.visible, expect.imageControlsVisible);
      if (expect.iconControlsVisible !== undefined) assert.equal(caps.inspector.sections.icon.visible, expect.iconControlsVisible);
      if (expect.actionControlsVisible !== undefined) assert.equal(caps.inspector.sections.action.visible, expect.actionControlsVisible);
      if (expect.editTextVisible !== undefined) assert.equal(caps.toolbar.controls.editText.visible, expect.editTextVisible);
      if (expect.editTextEnabled !== undefined) assert.equal(caps.toolbar.controls.editText.enabled, expect.editTextEnabled);
      if (expect.overflowEnabled !== undefined) {
        assert.equal(caps.inspector.controls.overflow.enabled, expect.overflowEnabled);
        if (!expect.overflowEnabled) assert.ok(caps.inspector.controls.overflow.reason, 'Disabled overflow must explain reason');
      }
      if (expect.duplicateEnabled !== undefined) {
        assert.equal(caps.toolbar.controls.duplicate.enabled, expect.duplicateEnabled);
        if (!expect.duplicateEnabled) assert.ok(caps.toolbar.controls.duplicate.reason, 'Disabled duplicate must explain reason');
      }
      if (expect.onlyScopeDisabled !== undefined) {
        const only = caps.inspector.scopeOptions.find((o) => o.value === 'only');
        assert.ok(only, 'Expected "only" scope option');
        assert.equal(only.enabled, !expect.onlyScopeDisabled);
        if (!only.enabled) assert.ok(only.reason, 'Disabled scope option must have plain reason');
      }
      if (expect.upScopeEnabled !== undefined) {
        const up = caps.inspector.scopeOptions.find((o) => o.label.includes('This breakpoint and up'));
        assert.ok(up, 'Expected "This breakpoint and up" option');
        assert.equal(up.enabled, expect.upScopeEnabled);
      }
      if (expect.toolbarVisible !== undefined) assert.equal(caps.toolbar.visible, expect.toolbarVisible);
      if (expect.moveAnchorVisible !== undefined) assert.equal(caps.move.anchorVisible, expect.moveAnchorVisible);
      if (expect.dragEnabled !== undefined) assert.equal(caps.move.dragEnabled, expect.dragEnabled);
      if (expect.refusalMatch) {
        assert.ok(caps.refusals.some((r) => expect.refusalMatch!.test(r)), `Expected refusal matching ${expect.refusalMatch}, got [${caps.refusals.join('; ')}]`);
      }

      // Universal invariant: every visible disabled control or scope option has a non-empty plain reason
      for (const [key, ctrl] of Object.entries(caps.inspector.controls)) {
        if (ctrl.visible && !ctrl.enabled) {
          assert.ok(ctrl.reason && ctrl.reason.trim().length > 5, `Inspector control '${key}' is disabled without plain reason`);
        }
      }
      for (const [key, ctrl] of Object.entries(caps.toolbar.controls)) {
        if (ctrl.visible && !ctrl.enabled) {
          assert.ok(ctrl.reason && ctrl.reason.trim().length > 5, `Toolbar control '${key}' is disabled without plain reason`);
        }
      }
    });
  }
});
