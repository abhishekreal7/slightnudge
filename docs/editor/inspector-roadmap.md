# Inspector Capability Roadmap & Deferred Controls

The following controls are deferred to subsequent releases. Each entry defines its exact Tailwind syntax, AST mutation target, and property conflict group to ensure seamless integration without syntax ambiguities or AST race conditions.

---

### 1. Per-Corner Border Radius
- **Tailwind Tokens**: `rounded-t-*`, `rounded-r-*`, `rounded-b-*`, `rounded-l-*`, `rounded-tl-*`, `rounded-tr-*`, `rounded-br-*`, `rounded-bl-*`
- **AST Mutation Target**: `updateStaticTailwindClass` on `JsxOpeningElement` / `JsxSelfClosingElement` `className`.
- **Conflict Group**: Conflicts with global `rounded-*` and opposite axis radius tokens. When per-corner is set, the global `rounded` token must either be decomposed or replaced with corner-specific tokens.
- **Planned UX**: An unlinked 4-corner visual input in the Border section.

---

### 2. Border Style
- **Tailwind Tokens**: `border-solid`, `border-dashed`, `border-dotted`, `border-double`, `border-none`
- **AST Mutation Target**: `updateStaticTailwindClass` property `borderStyle`.
- **Conflict Group**: Mutual exclusion within `border-(solid|dashed|dotted|double|none)`.
- **Planned UX**: Segmented icon control next to Border Width in the Border section.

---

### 3. Ring (Focus Ring & Glow)
- **Tailwind Tokens**: `ring`, `ring-0`, `ring-1`, `ring-2`, `ring-4`, `ring-8`, `ring-inset`, `ring-{color}`, `ring-offset-{width}`, `ring-offset-{color}`
- **AST Mutation Target**: Multi-token group under property `ring`.
- **Conflict Group**: Composes with `boxShadow`. Ring tokens compose independently from border and shadow in Tailwind v3/v4 via custom CSS variables (`--tw-ring-*`).
- **Planned UX**: Dedicated "Ring / Focus" disclosure under Effects.

---

### 4. Outline
- **Tailwind Tokens**: `outline`, `outline-0`, `outline-1`, `outline-2`, `outline-4`, `outline-8`, `outline-{color}`, `outline-offset-{width}`, `outline-dashed`, `outline-dotted`
- **AST Mutation Target**: Property `outline`.
- **Conflict Group**: Independent of border and box shadow; conflicts only with existing `outline-*` tokens.
- **Planned UX**: Accessible outline toggle under States & Transitions (specifically for `:focus-visible`).

---

### 5. Blend Modes
- **Tailwind Tokens**: `mix-blend-(normal|multiply|screen|overlay|darken|lighten|color-dodge|color-burn|hard-light|soft-light|difference|exclusion|hue|saturation|color|luminosity)`, `bg-blend-*`
- **AST Mutation Target**: Property `mixBlendMode` / `backgroundBlendMode`.
- **Conflict Group**: `mix-blend-*` mutually exclusive with other `mix-blend-*`.
- **Planned UX**: Dropdown inside Effects advanced options.

---

### 6. Text Wrap & Balance
- **Tailwind Tokens**: `text-wrap`, `text-nowrap`, `text-balance`, `text-pretty`
- **AST Mutation Target**: Property `textWrap`.
- **Conflict Group**: Mutually exclusive within `text-(wrap|nowrap|balance|pretty)`.
- **Planned UX**: Toggle buttons in Typography section for headline wrapping ("Balance" / "Pretty").

---

### 7. Line Clamp
- **Tailwind Tokens**: `line-clamp-1`, `line-clamp-2`, `line-clamp-3`, `line-clamp-4`, `line-clamp-5`, `line-clamp-6`, `line-clamp-none`
- **AST Mutation Target**: Property `lineClamp`.
- **Conflict Group**: Mutually exclusive within `line-clamp-*`.
- **Planned UX**: Number stepper or dropdown in Typography advanced options.
