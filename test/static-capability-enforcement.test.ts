import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';

const ROOT = path.resolve(process.cwd());

const MIGRATED_UI_FILES = [
  'components/slightnudge/EditorWorkspace.tsx',
  'components/slightnudge/RightToolDock.tsx',
  'components/slightnudge/LeftToolDock.tsx',
  'components/slightnudge/FramerControls.tsx',
  'components/slightnudge/SlightNudgeOverlay.tsx',
  'components/slightnudge/LayoutControls.tsx',
  'components/slightnudge/ConstraintControls.tsx',
  'components/slightnudge/ActionControls.tsx',
  'components/slightnudge/IconControls.tsx',
  'components/slightnudge/ImageContent.tsx',
  'components/slightnudge/ImageFraming.tsx',
  'components/slightnudge/ComponentProps.tsx',
];

const BANNED_AD_HOC_VISIBILITY_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Local ad-hoc isTextElement definition or tag array check',
    regex: /(?:function\s+isTextElement|\bconst\s+isTextElement\s*=|\bisTextTag\s*\(|(?:\['h1'|\/\^\(h\[1-6\])[^;\n]*(?:span|label|paragraph))/,
  },
  {
    label: 'Ad-hoc parentDisplay regex visibility check outside capabilities.ts',
    regex: /\/flex\|grid\/\.test\s*\([^)]*parentDisplay/,
  },
  {
    label: 'Ad-hoc borderRadius !== 0px bg-or-border visibility check',
    regex: /hasVisibleBgOrBorder\s*=/,
  },
  {
    label: 'Ad-hoc inline tag check for svg/img/action controls',
    regex: /(?:activeElement\.tag\s*===\s*'img'|activeElement\.tag\s*===\s*'svg'|\['a',\s*'button'\]\.includes\(\s*activeElement\.tag\))/,
  },
  {
    label: 'Ad-hoc isMediaEl / isSection regex outside capabilities.ts',
    regex: /\b(?:isMediaEl|isSection)\s*=\s*\/\^\(/,
  },
];

describe('Static capability enforcement guard across SlightNudge UI', () => {
  test('lib/editor/capabilities.ts exports capabilitiesFor', () => {
    const capSource = readFileSync(path.join(ROOT, 'lib/editor/capabilities.ts'), 'utf8');
    assert.match(capSource, /export\s+function\s+capabilitiesFor\s*\(/);
  });

  for (const relPath of MIGRATED_UI_FILES) {
    test(`${relPath} contains zero ad-hoc visibility predicates and consumes capability state`, () => {
      const source = readFileSync(path.join(ROOT, relPath), 'utf8');
      for (const rule of BANNED_AD_HOC_VISIBILITY_PATTERNS) {
        const match = source.match(rule.regex);
        assert.ok(
          !match,
          `${relPath} violates "${rule.label}": matched \`${match?.[0]}\``
        );
      }
    });
  }

  test('Primary UI orchestrators import capabilitiesFor from lib/editor/capabilities', () => {
    for (const orchestrator of [
      'components/slightnudge/EditorWorkspace.tsx',
      'components/slightnudge/RightToolDock.tsx',
      'components/slightnudge/FramerControls.tsx',
      'components/slightnudge/ConstraintControls.tsx',
      'components/slightnudge/LayoutControls.tsx',
      'components/slightnudge/SlightNudgeOverlay.tsx',
    ]) {
      const source = readFileSync(path.join(ROOT, orchestrator), 'utf8');
      assert.match(
        source,
        /capabilitiesFor|ElementCapabilities/,
        `${orchestrator} must consume capabilitiesFor / ElementCapabilities`
      );
    }
  });
});
