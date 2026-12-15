import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Project, SyntaxKind } from 'ts-morph';
import {
  editableClassLiteral,
  inspectElement,
  isConcatenatedClassLiteral,
  updateStaticInlineStyle,
  updateStaticTailwindClass,
} from '../lib/slightnudge/ast-nudger';

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'sn-cva-inline-'));

try {
  // 1. CVA single-use base string editing & per-call className override editing.
  const cvaBaseFile = path.join(temp, 'CvaBase.tsx');
  const cvaBaseSource = [
    `import { cva } from 'class-variance-authority';`,
    `const ctaVariants = cva("px-4 py-2 rounded-md text-sm", { variants: { tone: { primary: "bg-blue-600 text-white" } } });`,
    `export function CtaButton() { return <button className={ctaVariants({ tone: "primary" })}>Go</button>; }`,
  ].join('\n');
  await fs.writeFile(cvaBaseFile, cvaBaseSource);
  const inspectedBase = inspectElement({ filePath: cvaBaseFile, sourceText: cvaBaseSource, line: 3, column: 38, tagName: 'button' });
  assert.equal(inspectedBase.safeToEdit, true);
  assert.equal(inspectedBase.className, 'px-4 py-2 rounded-md text-sm');
  const editedBase = updateStaticTailwindClass({ filePath: cvaBaseFile, sourceText: cvaBaseSource, line: 3, column: 38, property: 'borderRadius', value: 'rounded-xl', dryRun: true });
  assert.equal(editedBase.success, true);
  assert.match(editedBase.updatedSource!, /cva\("px-4 py-2 rounded-xl text-sm"/);

  const cvaOverrideFile = path.join(temp, 'CvaOverride.tsx');
  const cvaOverrideSource = [
    `import { cva } from 'class-variance-authority';`,
    `export const btnVariants = cva("inline-flex rounded-md", { variants: { size: { md: "px-4" } } });`,
    `export function Pair() {`,
    `  return <div>`,
    `    <button className={btnVariants({ size: "md" })}>Shared</button>`,
    `    <button className={btnVariants({ size: "md", className: "px-4 text-sm" })}>Custom</button>`,
    `  </div>;`,
    `}`,
  ].join('\n');
  await fs.writeFile(cvaOverrideFile, cvaOverrideSource);
  // First button shares exported btnVariants without override -> blocked cleanly.
  const sharedInspected = inspectElement({ filePath: cvaOverrideFile, sourceText: cvaOverrideSource, line: 5, column: 5, tagName: 'button' });
  assert.equal(sharedInspected.safeToEdit, false);
  // Second button has an explicit literal className override -> editable safely.
  const overrideInspected = inspectElement({ filePath: cvaOverrideFile, sourceText: cvaOverrideSource, line: 6, column: 5, tagName: 'button' });
  assert.equal(overrideInspected.safeToEdit, true);
  assert.equal(overrideInspected.className, 'px-4 text-sm');
  const overrideProject = new Project({ useInMemoryFileSystem: true });
  const overrideAst = overrideProject.createSourceFile('/cva.tsx', cvaOverrideSource);
  const overrideBtn = overrideAst.getDescendantsOfKind(SyntaxKind.JsxOpeningElement).find(el => el.getStartLineNumber() === 6)!;
  const overrideLit = editableClassLiteral(overrideBtn.getAttribute('className') && (overrideBtn.getAttribute('className') as any).getInitializer());
  assert.equal(isConcatenatedClassLiteral(overrideLit), true);

  // 2. CSS Modules inspection + inline style editing for non-Tailwind projects.
  const cssFile = path.join(temp, 'Card.module.css');
  await fs.writeFile(cssFile, `.card {\n  padding: 16px;\n  background-color: #ffffff;\n}\n`);
  const cssCompFile = path.join(temp, 'Card.tsx');
  const cssCompSource = [
    `import styles from './Card.module.css';`,
    `export function Card() {`,
    `  return <section className={styles.card}>Hello CSS</section>;`,
    `}`,
  ].join('\n');
  await fs.writeFile(cssCompFile, cssCompSource);
  const cssInspected = inspectElement({ filePath: cssCompFile, sourceText: cssCompSource, line: 3, column: 10, tagName: 'section' });
  assert.equal(cssInspected.inlineStyleEditable, true);
  assert.equal(cssInspected.cssModuleClass, 'card');
  assert.equal(cssInspected.cssModuleDeclarations?.padding, '16px');
  assert.equal(cssInspected.cssModuleDeclarations?.['background-color'], '#ffffff');

  const addedInline = updateStaticInlineStyle({
    filePath: cssCompFile,
    sourceText: cssCompSource,
    line: 3,
    column: 10,
    property: 'backgroundColor',
    value: '#f8fafc',
    dryRun: true,
  });
  assert.equal(addedInline.success, true);
  assert.match(addedInline.updatedSource!, /style=\{\{\s*backgroundColor:\s*"#f8fafc"\s*\}\}/);

  const updatedInline = updateStaticInlineStyle({
    filePath: cssCompFile,
    sourceText: addedInline.updatedSource!,
    line: 3,
    column: 10,
    property: 'textColor',
    value: '#0f172a',
    dryRun: true,
  });
  assert.equal(updatedInline.success, true);
  assert.match(updatedInline.updatedSource!, /color:\s*"#0f172a"/);

  const dangerousInline = updateStaticInlineStyle({
    filePath: cssCompFile,
    sourceText: cssCompSource,
    line: 3,
    column: 10,
    property: 'backgroundColor',
    value: 'red; behavior: url(evil)',
    dryRun: true,
  });
  assert.equal(dangerousInline.success, false);

  console.log('PASS CVA base/override editing, CSS Module rule inspection, and safe inline style mutation');
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
