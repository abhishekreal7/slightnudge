import type { ProjectCompatibility } from './project-compatibility';

export interface EditingCapability {
  id: 'text' | 'styles' | 'responsive' | 'generated';
  label: string;
  state: 'available' | 'setup' | 'limited' | 'unsupported';
  detail: string;
}

/** Metadata guidance, never a claim that an individual element has passed. */
export function editingCapabilities(report: ProjectCompatibility): { items: EditingCapability[]; nextStep: string } {
  const mapping = report.checks.find(check => check.id === 'framework');
  const styles = report.checks.find(check => check.id === 'styles');
  const ready = report.sourceMapping && mapping?.state === 'available';
  const state = !report.sourceMapping ? 'unsupported' : !ready ? 'setup' : 'available';
  const styleState = state !== 'available' ? state : styles?.state === 'available' ? 'available' : styles?.state === 'setup' ? 'setup' : 'limited';
  return {
    nextStep: !report.sourceMapping ? mapping?.detail || 'Choose a supported application.'
      : !ready ? 'Install dependencies in this app’s folder, then reopen project setup to check the installed runtime.'
      : report.sourceAdapter === 'vite-react'
        ? report.tailwindVersion
          ? 'Enable source mapping, restart the Vite dev server, and connect its local preview. Each edit is verified before it enters your draft.'
          : 'Enable source mapping, restart the Vite dev server, and connect its local preview to edit JSX text, CSS Modules, and inline styles.'
      : report.sourceAdapter === 'vite-template'
        ? `Enable source mapping or start the ${report.framework} dev server, then connect its local preview. Static text, CSS rules, and inline styles are supported.`
      : report.router === 'unknown' ? 'Connect a development preview and try one static element first. This page structure has not completed editing qualification.'
      : 'Enable source mapping, restart the dev server (Turbopack or Webpack), and connect its local preview. Each edit is verified before it enters your draft.',
    items: [
      { id: 'text', label: 'Text and button labels', state, detail: state === 'available'
        ? report.sourceAdapter === 'vite-template' ? 'Static template text can be edited in place after connection.' : 'Literal JSX text can be edited in place after connection. Button icons and destinations are preserved.'
        : state === 'setup' ? 'Install the app’s dependencies before connecting source editing.' : 'Source text editing requires a supported source adapter.' },
      { id: 'styles', label: 'Appearance and layout', state: styleState, detail: styleState === 'available' ? 'Literal Tailwind classes support typography, spacing, sizing and layout. The project’s CSS must confirm the result.' : styleState === 'setup' ? 'Install the declared compiler before checking style edits.' : styleState === 'unsupported' ? 'The source adapter is unavailable for this framework or version.' : 'CSS modules, CSS-in-JS and arbitrary styles are preserved; install a supported Tailwind compiler for utility edits.' },
      { id: 'responsive', label: 'Responsive styles', state: styleState, detail: styleState === 'available' ? 'Breakpoints come from the installed compiler. Choose a matching preview width to edit that scope.' : 'Responsive utility editing needs source mapping and an installed Tailwind 3 or 4 compiler.' },
      { id: 'generated', label: 'Generated and shared content', state: 'limited', detail: 'Translations, prop-driven labels, repeated components and dynamic classes may need changes in code. Unsupported edits explain the reason before changing source.' },
    ],
  };
}

export function nextDevCommand(_version?: string): string {
  // Both Turbopack (Next 15.3+/16 default) and Webpack dev servers are supported by the adapter.
  return 'npx next dev --hostname 127.0.0.1 --port 3001';
}
