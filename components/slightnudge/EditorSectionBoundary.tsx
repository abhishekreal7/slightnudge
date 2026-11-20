'use client';

import { Component, type ReactNode } from 'react';

export class EditorSectionBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="p-4 text-slate-800" role="alert">
      <p>{this.props.name} could not load.</p>
      <button type="button" className="underline" onClick={() => this.setState({ failed: false })}>Retry {this.props.name.toLowerCase()}</button>
    </section>;
  }
}

