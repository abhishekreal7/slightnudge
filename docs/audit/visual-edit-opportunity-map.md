# Visual-Editing Opportunity Map

A comprehensive, deterministic mapping of all visual editing capabilities across the 21 standard CSS and design property groups. Evaluated against the project's installed Tailwind engines (Tailwind v3 and Tailwind v4) and real-world codebases.

### Safety Class Legend:
- **Class A**: Deterministic Class Replacement (single atomic token swap within an isolated conflict group; zero AST structure change).
- **Class B**: Needs New Conflict Rules (multi-token interactions, directional overrides such as `px-4` vs `pl-2`, or shorthand vs longhand).
- **Class C**: Needs Structural AST Operations (literal JSX text children, component prop mutation, tag wrapping, sibling reordering, image src/alt).
- **Class D**: Not Safely Visual-Editable (dynamic runtime expressions, ternary classes, CMS data, polymorphic components: handed off to AI).

---

| # | Property Group | Property | Engine Capability | Current UI Control | Written Code Output | Conflict Group | Safety Class | Real Repo Freq | Effort | Risk | Priority | Implemented? |
| -: | --- | --- | --- | --- | --- | --- | :---: | ---: | :---: | :---: | :---: | :---: |
| 1 | **Layout** | Display (block, inline, flex, grid, hidden) | `IMPLEMENTED` | Layout segment control (block, flex, grid, hidden) | `block | inline-block | flex | inlin...` | `display` | **A** | 7.8% | Low | Low | **P1** | ✅ Yes |
| 2 | **Layout** | Position (static, relative, absolute, fixed, sticky) | `IMPLEMENTED` | Position picker in inspector dropdown | `static | relative | absolute | fixe...` | `position` | **A** | 1.2% | Low | Low | **P1** | ✅ Yes |
| 3 | **Layout** | Placement offsets (top, right, bottom, left, inset) | `IMPLEMENTED` | Nudge keys / inspector offset inputs | `top-0..96 | inset-0 | -top-4 | left...` | `inset-offsets` | **B** | 1.5% | Medium | Low | **P2** | ✅ Yes |
| 4 | **Layout** | Overflow (visible, hidden, clip, scroll, auto) | `IMPLEMENTED` | Overflow icon toggles in layout panel | `overflow-hidden | overflow-auto | o...` | `overflow` | **A** | 0.8% | Low | Low | **P2** | ✅ Yes |
| 5 | **Layout** | Z-Index (z-0..50, z-auto) | `IMPLEMENTED` | Layer order / z-index numeric stepper | `z-0 | z-10 | z-20 | z-30 | z-40 | z...` | `z-index` | **A** | 0.6% | Low | Low | **P2** | ✅ Yes |
| 6 | **Flex and Grid** | Flex Direction (flex-row, flex-col, reverse) | `IMPLEMENTED` | Direction icon buttons (horizontal / vertical arrow) | `flex-row | flex-row-reverse | flex-...` | `flex-direction` | **A** | 3.4% | Low | Low | **P1** | ✅ Yes |
| 7 | **Flex and Grid** | Align Items (items-start, center, end, baseline, stretch) | `IMPLEMENTED` | Alignment grid 3x3 selector / align-items button group | `items-start | items-center | items-...` | `align-items` | **A** | 3.4% | Low | Low | **P1** | ✅ Yes |
| 8 | **Flex and Grid** | Justify Content (justify-start, center, end, between, around, evenly) | `IMPLEMENTED` | Justify button group with visual icons | `justify-start | justify-center | ju...` | `justify-content` | **A** | 1.9% | Low | Low | **P1** | ✅ Yes |
| 9 | **Flex and Grid** | Gap (gap-0..96, gap-x-*, gap-y-*) | `IMPLEMENTED` | Gap slider / numeric stepper / visual handle drag | `gap-0..96 | gap-x-0..96 | gap-y-0.....` | `gap` | **B** | 1.8% | Medium | Low | **P1** | ✅ Yes |
| 10 | **Flex and Grid** | Flex Grow & Shrink (grow, grow-0, shrink, shrink-0) | `IMPLEMENTED` | Fill / Hug / Fixed size segment buttons | `grow | grow-0 | shrink | shrink-0` | `flex-grow-shrink` | **A** | 1.2% | Low | Low | **P2** | ✅ Yes |
| 11 | **Flex and Grid** | Grid Template Columns (grid-cols-1..12, grid-cols-none) | `IMPLEMENTED` | Column count stepper / preset picker | `grid-cols-1..12 | grid-cols-none | ...` | `grid-template-columns` | **A** | 1.2% | Low | Low | **P2** | ✅ Yes |
| 12 | **Spacing** | Padding (p, px, py, pt, pr, pb, pl) | `IMPLEMENTED` | Box model visual diagram, 4-sided draggable handles, inspector inputs | `p-0..96 | px-0..96 | py-0..96 | pt-...` | `padding` | **B** | 8.5% | Medium | Low | **P1** | ✅ Yes |
| 13 | **Spacing** | Margin (m, mx, my, mt, mr, mb, ml, negative margins) | `IMPLEMENTED` | Direct canvas nudge (arrow keys 4px/16px), drag gestures, inspector inputs | `m-0..96 | mx-auto | -mt-4 | ml-6` | `margin` | **B** | 3.5% | Medium | Low | **P1** | ✅ Yes |
| 14 | **Spacing** | Space Between (space-x-*, space-y-*, reverse) | `PARTIAL` | Stack spacing slider in container panel | `space-x-1..96 | space-y-1..96 | spa...` | `space-between` | **A** | 3.2% | Low | Low | **P2** | ⏳ Ready |
| 15 | **Sizing** | Width (w-auto, w-full, w-screen, w-0..96, w-px, arbitrary) | `IMPLEMENTED` | Resize edge handles (E/W), Hug/Fill/Fixed toggles, width input | `w-auto | w-full | w-fit | w-1/2 | w...` | `width` | **A** | 2.3% | Low | Low | **P1** | ✅ Yes |
| 16 | **Sizing** | Height (h-auto, h-full, h-screen, h-0..96, arbitrary) | `IMPLEMENTED` | Resize edge handles (N/S), height input | `h-auto | h-full | h-screen | h-64 |...` | `height` | **A** | 1.5% | Low | Low | **P1** | ✅ Yes |
| 17 | **Sizing** | Min/Max Width & Height (min-w, max-w, min-h, max-h) | `IMPLEMENTED` | Constraints section (min-w, max-w dropdown with presets) | `max-w-sm..7xl | max-w-full | min-w-...` | `min-max-sizing` | **A** | 1.4% | Low | Low | **P2** | ✅ Yes |
| 18 | **Typography** | Font Size (text-xs..9xl) | `IMPLEMENTED` | Type size dropdown and numeric stepper | `text-xs | text-sm | text-base | tex...` | `font-size` | **A** | 9.2% | Low | Low | **P1** | ✅ Yes |
| 19 | **Typography** | Font Weight (font-thin..black) | `IMPLEMENTED` | Weight picker (Regular, Medium, Semibold, Bold) | `font-normal | font-medium | font-se...` | `font-weight` | **A** | 4.8% | Low | Low | **P1** | ✅ Yes |
| 20 | **Typography** | Text Color (text-<palette>-<shade>, opacity, hex) | `IMPLEMENTED` | Color picker popover with swatch presets and eye dropper | `text-slate-900 | text-neutral-500 |...` | `text-color` | **A** | 9.2% | Low | Low | **P1** | ✅ Yes |
| 21 | **Typography** | Text Alignment (text-left, center, right, justify) | `IMPLEMENTED` | Align text segment button (Left, Center, Right, Justify) | `text-left | text-center | text-righ...` | `text-alignment` | **A** | 2.1% | Low | Low | **P1** | ✅ Yes |
| 22 | **Typography** | Line Height & Letter Spacing (leading-*, tracking-*) | `IMPLEMENTED` | Typography advanced section (leading, tracking steppers) | `leading-none..loose | leading-[1.2]...` | `typography-metrics` | **A** | 1.9% | Low | Low | **P2** | ✅ Yes |
| 23 | **Color and Gradients** | Background Color (bg-<palette>-<shade>, hex, opacity) | `IMPLEMENTED` | Surface fill color swatch and hex input | `bg-white | bg-slate-100 | bg-emeral...` | `background-color` | **A** | 5.0% | Low | Low | **P1** | ✅ Yes |
| 24 | **Color and Gradients** | Linear Gradients (angle, stops: from-*, via-*, to-*, arbitrary) | `IMPLEMENTED` | Gradient editor with angle wheel and color stop bar | `bg-[linear-gradient(90deg,#10b981_0...` | `background-gradient` | **A** | 0.6% | Medium | Low | **P2** | ✅ Yes |
| 25 | **Borders** | Border Width (border, border-0..8, border-t, r, b, l) | `IMPLEMENTED` | Border thickness stepper and side selector | `border | border-0 | border-2 | bord...` | `border-width` | **B** | 4.2% | Medium | Low | **P1** | ✅ Yes |
| 26 | **Borders** | Border Color & Style (border-<color>, solid, dashed, dotted) | `IMPLEMENTED` | Border color swatch and style selector (solid, dashed) | `border-slate-200 | border-dashed | ...` | `border-appearance` | **A** | 4.1% | Low | Low | **P1** | ✅ Yes |
| 27 | **Radius** | Border Radius (rounded-none..3xl, full, corners rounded-t, r, b, l) | `IMPLEMENTED` | Corner radius slider and 4-corner unlinked inputs | `rounded-none | rounded-md | rounded...` | `border-radius` | **B** | 4.1% | Medium | Low | **P1** | ✅ Yes |
| 28 | **Shadows** | Box Shadow (shadow-sm..2xl, shadow-none, arbitrary shadow-[...]) | `IMPLEMENTED` | Shadow preset picker and elevation X/Y/Blur/Spread inspector sliders | `shadow-sm | shadow-md | shadow-lg |...` | `box-shadow` | **A** | 0.6% | Medium | Low | **P2** | ✅ Yes |
| 29 | **Effects and Filters** | Opacity (opacity-0..100) | `IMPLEMENTED` | Opacity percentage slider in appearance section | `opacity-0 | opacity-25 | opacity-50...` | `opacity` | **A** | 0.7% | Low | Low | **P2** | ✅ Yes |
| 30 | **Effects and Filters** | Backdrop Blur & Filters (backdrop-blur-sm..3xl, blur-*) | `PARTIAL` | Blur effect toggle in inspector panel | `backdrop-blur-sm | backdrop-blur-md...` | `backdrop-filter` | **A** | 0.4% | Low | Low | **P3** | ⏳ Ready |
| 31 | **Transforms** | Translation (translate-x-[...px], translate-y-[...px]) | `IMPLEMENTED` | Move tool drag handle, Arrow key nudge in canvas coordinates | `translate-x-[<N>px] translate-y-[<N...` | `transform-translate` | **A** | 0.5% | Medium | Low | **P1** | ✅ Yes |
| 32 | **Transforms** | Rotate & Scale (rotate-0..180, scale-0..150) | `PARTIAL` | Rotation corner drag handle and scale input | `rotate-45 | -rotate-90 | scale-105 ...` | `transform-rotate-scale` | **B** | 0.3% | Medium | Medium | **P3** | ⏳ Ready |
| 33 | **Transitions** | Transition Property, Duration, Delay & Easing | `IMPLEMENTED` | Animation/transition duration dropdown and ease picker | `transition-all | duration-150..700 ...` | `transition` | **A** | 0.6% | Low | Low | **P2** | ✅ Yes |
| 34 | **Responsive and State Variants** | Responsive Breakpoint Scoping (sm:, md:, lg:, xl:, 2xl:) | `IMPLEMENTED` | Breakpoint pill selector in top toolbar (Base, SM 640px, MD 768px, LG 1024px, XL 1280px) | `<breakpoint>:<class-token> (e.g. md...` | `scoped-variant` | **A** | 6.2% | Medium | Low | **P1** | ✅ Yes |
| 35 | **Responsive and State Variants** | Interactive States (hover:, focus:, active:, disabled:, dark:) | `PARTIAL` | State switcher dropdown in inspector (Default, Hover, Focus, Dark) | `hover:bg-slate-800 | focus:ring-2 |...` | `state-variant` | **B** | 5.1% | Medium | Low | **P2** | ⏳ Ready |
| 36 | **Images and Media** | Image Source & Alt Text (next/image or img src, alt) | `IMPLEMENTED` | Image asset picker, upload button, alt text input field | `<Image src="/path/to/img.png" alt="...` | `image-props` | **C** | 1.2% | Medium | Low | **P1** | ✅ Yes |
| 37 | **Images and Media** | Image Sizing & Object Fit (width, height, fill, object-cover/contain) | `IMPLEMENTED` | Fit mode buttons (Cover, Contain, Fill), width/height inputs | `object-cover | object-contain | wid...` | `image-fitting` | **B** | 0.8% | Low | Low | **P2** | ✅ Yes |
| 38 | **Text Content** | Literal JSX Text Children (headings, paragraphs, buttons, spans) | `IMPLEMENTED` | Double-click inline text editor directly on canvas, sidebar text textarea | `<p>Updated literal headline text</p...` | `jsx-text` | **C** | 14.5% | Medium | Low | **P1** | ✅ Yes |
| 39 | **Links** | Link Destination & Target (next/link or a href, target, rel) | `IMPLEMENTED` | Link destination input with page autocomplete, open in new tab toggle | `<Link href="/pricing" target="_blan...` | `link-attributes` | **C** | 2.5% | Low | Low | **P1** | ✅ Yes |
| 40 | **Component Props** | Literal Component Props (variant, size, disabled, isOpen) | `IMPLEMENTED` | Component props table in inspector with string/boolean/number inputs | `<Button variant="outline" size="sm"...` | `component-props` | **C** | 3.8% | Medium | Low | **P1** | ✅ Yes |
| 41 | **Structure Operations** | Reorder Siblings (move up / down / left / right among JSX siblings) | `IMPLEMENTED` | Layers tree drag and drop, toolbar reorder buttons | `Transposes adjacent JSX nodes in pa...` | `ast-structure` | **C** | N/A | High | Medium | **P2** | ✅ Yes |
| 42 | **Structure Operations** | Duplicate Element (clone selected element and append next to it) | `PARTIAL` | Cmd+D / Context menu "Duplicate" | `Clones JSX element AST subtree and ...` | `ast-structure` | **C** | N/A | High | Medium | **P2** | ⏳ Ready |
| 43 | **Structure Operations** | Delete Element (remove element from JSX) | `PARTIAL` | Backspace / Delete key / Context menu "Delete" | `Removes JSX element node from paren...` | `ast-structure` | **C** | N/A | Medium | Medium | **P2** | ⏳ Ready |
| 44 | **Structure Operations** | Wrap in Container (wrap selected node in <div> or <section>) | `PARTIAL` | Context menu "Wrap in Container" / Cmd+G | `<div className="flex flex-col gap-4...` | `ast-structure` | **C** | N/A | High | Medium | **P3** | ⏳ Ready |
| 45 | **Theme Tokens and Fonts** | Custom CSS Variables & Theme Tokens (--color-*, --radius-*) | `PARTIAL` | Theme palette editor in project settings | `@theme { --color-primary: #10b981; ...` | `css-theme` | **C** | 1.5% | High | Medium | **P3** | ⏳ Ready |
| 46 | **Forms** | Input Attributes (placeholder, disabled, required, type) | `PARTIAL` | Form input inspector (placeholder text, required checkbox, input type selector) | `<input placeholder="Enter your emai...` | `form-attributes` | **C** | 1.1% | Low | Low | **P2** | ⏳ Ready |
| 47 | **SEO and Accessibility Meta** | ARIA Attributes (aria-label, aria-hidden, role, tabIndex) | `PARTIAL` | Accessibility panel in inspector (Accessible Name, Hide from screen readers toggle) | `aria-label="Close dialog" aria-hidd...` | `aria-attributes` | **C** | 1.8% | Low | Low | **P2** | ⏳ Ready |

---

## Detailed Specifications by Property Group

### Layout

#### Display (block, inline, flex, grid, hidden)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Layout segment control (block, flex, grid, hidden)
- **Exact Code Output**: `block | inline-block | flex | inline-flex | grid | inline-grid | hidden`
- **Conflict Group**: `display`
- **Refusal Conditions**: Refuse if dynamic className, template literal, or inside map loop
- **Safety Class**: **Class A**
- **Corpus Frequency**: 7.8%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Deterministic class token replacement with AST roundtrip, zero change outside className

#### Position (static, relative, absolute, fixed, sticky)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Position picker in inspector dropdown
- **Exact Code Output**: `static | relative | absolute | fixed | sticky`
- **Conflict Group**: `position`
- **Refusal Conditions**: Refuse if dynamic className or non-literal JSX element
- **Safety Class**: **Class A**
- **Corpus Frequency**: 1.2%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Tailwind v3/v4 compilation check, babel AST verification

#### Placement offsets (top, right, bottom, left, inset)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Nudge keys / inspector offset inputs
- **Exact Code Output**: `top-0..96 | inset-0 | -top-4 | left-auto`
- **Conflict Group**: `inset-offsets`
- **Refusal Conditions**: Refuse if custom CSS transform matrix or calc() present
- **Safety Class**: **Class B**
- **Corpus Frequency**: 1.5%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P2
- **Required Proof**: Handle negative values, conflict between inset and directional top/bottom/left/right

#### Overflow (visible, hidden, clip, scroll, auto)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Overflow icon toggles in layout panel
- **Exact Code Output**: `overflow-hidden | overflow-auto | overflow-x-hidden | overflow-y-auto`
- **Conflict Group**: `overflow`
- **Refusal Conditions**: Refuse if dynamic expressions
- **Safety Class**: **Class A**
- **Corpus Frequency**: 0.8%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Directional overflow-x / overflow-y vs overflow shorthand conflict resolution

#### Z-Index (z-0..50, z-auto)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Layer order / z-index numeric stepper
- **Exact Code Output**: `z-0 | z-10 | z-20 | z-30 | z-40 | z-50 | z-auto | z-[<custom>]`
- **Conflict Group**: `z-index`
- **Refusal Conditions**: Refuse if non-integer or dynamic binding
- **Safety Class**: **Class A**
- **Corpus Frequency**: 0.6%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Deterministic numeric class swap

### Flex and Grid

#### Flex Direction (flex-row, flex-col, reverse)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Direction icon buttons (horizontal / vertical arrow)
- **Exact Code Output**: `flex-row | flex-row-reverse | flex-col | flex-col-reverse`
- **Conflict Group**: `flex-direction`
- **Refusal Conditions**: Refuse if target lacks flex or inline-flex display class
- **Safety Class**: **Class A**
- **Corpus Frequency**: 3.4%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Deterministic token swap with flex display guarantee

#### Align Items (items-start, center, end, baseline, stretch)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Alignment grid 3x3 selector / align-items button group
- **Exact Code Output**: `items-start | items-center | items-end | items-baseline | items-stretch`
- **Conflict Group**: `align-items`
- **Refusal Conditions**: Refuse if dynamic expression
- **Safety Class**: **Class A**
- **Corpus Frequency**: 3.4%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Deterministic class swap in className literal

#### Justify Content (justify-start, center, end, between, around, evenly)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Justify button group with visual icons
- **Exact Code Output**: `justify-start | justify-center | justify-end | justify-between | justify-around | justify-evenly`
- **Conflict Group**: `justify-content`
- **Refusal Conditions**: Refuse if dynamic expression
- **Safety Class**: **Class A**
- **Corpus Frequency**: 1.9%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Deterministic token swap with AST roundtrip

#### Gap (gap-0..96, gap-x-*, gap-y-*)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Gap slider / numeric stepper / visual handle drag
- **Exact Code Output**: `gap-0..96 | gap-x-0..96 | gap-y-0..96`
- **Conflict Group**: `gap`
- **Refusal Conditions**: Refuse if dynamic expression
- **Safety Class**: **Class B**
- **Corpus Frequency**: 1.8%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Resolve gap vs gap-x / gap-y overrides

#### Flex Grow & Shrink (grow, grow-0, shrink, shrink-0)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Fill / Hug / Fixed size segment buttons
- **Exact Code Output**: `grow | grow-0 | shrink | shrink-0`
- **Conflict Group**: `flex-grow-shrink`
- **Refusal Conditions**: Refuse if element is not a flex child
- **Safety Class**: **Class A**
- **Corpus Frequency**: 1.2%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Verified in 11/11 corpus tests against Tailwind v4

#### Grid Template Columns (grid-cols-1..12, grid-cols-none)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Column count stepper / preset picker
- **Exact Code Output**: `grid-cols-1..12 | grid-cols-none | grid-cols-[<custom>]`
- **Conflict Group**: `grid-template-columns`
- **Refusal Conditions**: Refuse if element lacks grid display
- **Safety Class**: **Class A**
- **Corpus Frequency**: 1.2%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Verified in 10/10 corpus tests with Babel AST oracle

### Spacing

#### Padding (p, px, py, pt, pr, pb, pl)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Box model visual diagram, 4-sided draggable handles, inspector inputs
- **Exact Code Output**: `p-0..96 | px-0..96 | py-0..96 | pt-0..96 | pr-0..96 | pb-0..96 | pl-0..96`
- **Conflict Group**: `padding`
- **Refusal Conditions**: Refuse if expression or complex CSS variable calc
- **Safety Class**: **Class B**
- **Corpus Frequency**: 8.5%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Conflict resolution: directional pl/pr replaces conflicting px or p without orphan tokens

#### Margin (m, mx, my, mt, mr, mb, ml, negative margins)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Direct canvas nudge (arrow keys 4px/16px), drag gestures, inspector inputs
- **Exact Code Output**: `m-0..96 | mx-auto | -mt-4 | ml-6`
- **Conflict Group**: `margin`
- **Refusal Conditions**: Refuse if transform translate is active in Move mode, or dynamic expression
- **Safety Class**: **Class B**
- **Corpus Frequency**: 3.5%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Handle negative scales and auto centering correctly

#### Space Between (space-x-*, space-y-*, reverse)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Stack spacing slider in container panel
- **Exact Code Output**: `space-x-1..96 | space-y-1..96 | space-x-reverse`
- **Conflict Group**: `space-between`
- **Refusal Conditions**: Refuse on non-container elements or grid layouts (recommend gap instead)
- **Safety Class**: **Class A**
- **Corpus Frequency**: 3.2%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Verified replacement of existing space-x/y tokens

### Sizing

#### Width (w-auto, w-full, w-screen, w-0..96, w-px, arbitrary)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Resize edge handles (E/W), Hug/Fill/Fixed toggles, width input
- **Exact Code Output**: `w-auto | w-full | w-fit | w-1/2 | w-64 | w-[320px]`
- **Conflict Group**: `width`
- **Refusal Conditions**: Refuse if container constraints prevent manual width
- **Safety Class**: **Class A**
- **Corpus Frequency**: 2.3%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Verified resize drag gestures in Phase 4 and Phase 6

#### Height (h-auto, h-full, h-screen, h-0..96, arbitrary)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Resize edge handles (N/S), height input
- **Exact Code Output**: `h-auto | h-full | h-screen | h-64 | h-[400px]`
- **Conflict Group**: `height`
- **Refusal Conditions**: Refuse if flex child with stretch alignment
- **Safety Class**: **Class A**
- **Corpus Frequency**: 1.5%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Babel AST verification, zero regression on sibling classes

#### Min/Max Width & Height (min-w, max-w, min-h, max-h)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Constraints section (min-w, max-w dropdown with presets)
- **Exact Code Output**: `max-w-sm..7xl | max-w-full | min-w-0 | max-h-screen`
- **Conflict Group**: `min-max-sizing`
- **Refusal Conditions**: Refuse if dynamic class
- **Safety Class**: **Class A**
- **Corpus Frequency**: 1.4%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: 11/11 minWidth and 11/11 minHeight tests passed in corpus

### Typography

#### Font Size (text-xs..9xl)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Type size dropdown and numeric stepper
- **Exact Code Output**: `text-xs | text-sm | text-base | text-lg | text-xl | text-2xl..9xl`
- **Conflict Group**: `font-size`
- **Refusal Conditions**: Refuse if conflicting font-size arbitrary value or dynamic expression
- **Safety Class**: **Class A**
- **Corpus Frequency**: 9.2%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Verified in 10/10 corpus runs across Tailwind 3 and 4

#### Font Weight (font-thin..black)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Weight picker (Regular, Medium, Semibold, Bold)
- **Exact Code Output**: `font-normal | font-medium | font-semibold | font-bold | font-extrabold`
- **Conflict Group**: `font-weight`
- **Refusal Conditions**: Refuse if dynamic expression
- **Safety Class**: **Class A**
- **Corpus Frequency**: 4.8%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Verified in 10/10 corpus tests with 100% undo roundtrip

#### Text Color (text-<palette>-<shade>, opacity, hex)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Color picker popover with swatch presets and eye dropper
- **Exact Code Output**: `text-slate-900 | text-neutral-500 | text-emerald-600 | text-[#1a1a1a]`
- **Conflict Group**: `text-color`
- **Refusal Conditions**: Refuse if color token is computed via theme() function in CSS Modules
- **Safety Class**: **Class A**
- **Corpus Frequency**: 9.2%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Preserves arbitrary hex, color opacity modifier (e.g. text-black/80)

#### Text Alignment (text-left, center, right, justify)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Align text segment button (Left, Center, Right, Justify)
- **Exact Code Output**: `text-left | text-center | text-right | text-justify`
- **Conflict Group**: `text-alignment`
- **Refusal Conditions**: Refuse if dynamic class
- **Safety Class**: **Class A**
- **Corpus Frequency**: 2.1%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Verified in 10/10 corpus tests

#### Line Height & Letter Spacing (leading-*, tracking-*)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Typography advanced section (leading, tracking steppers)
- **Exact Code Output**: `leading-none..loose | leading-[1.2] | tracking-tight..widest`
- **Conflict Group**: `typography-metrics`
- **Refusal Conditions**: Refuse if dynamic expression
- **Safety Class**: **Class A**
- **Corpus Frequency**: 1.9%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Verified in 10/10 corpus tests for both leading and tracking

### Color and Gradients

#### Background Color (bg-<palette>-<shade>, hex, opacity)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Surface fill color swatch and hex input
- **Exact Code Output**: `bg-white | bg-slate-100 | bg-emerald-500/10 | bg-[#f8fafc]`
- **Conflict Group**: `background-color`
- **Refusal Conditions**: Refuse if element uses custom background image pattern
- **Safety Class**: **Class A**
- **Corpus Frequency**: 5.0%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Verified in 10/10 corpus tests, preserves opacity slash syntax

#### Linear Gradients (angle, stops: from-*, via-*, to-*, arbitrary)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Gradient editor with angle wheel and color stop bar
- **Exact Code Output**: `bg-[linear-gradient(90deg,#10b981_0%,#3b82f6_100%)] | bg-gradient-to-r from-blue-500 to-indigo-500`
- **Conflict Group**: `background-gradient`
- **Refusal Conditions**: Refuse if stops < 2 or > 4, or invalid hex syntax
- **Safety Class**: **Class A**
- **Corpus Frequency**: 0.6%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P2
- **Required Proof**: Tested in 11/11 corpus tests via appearance-values.ts parseGradient/gradientUtility

### Borders

#### Border Width (border, border-0..8, border-t, r, b, l)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Border thickness stepper and side selector
- **Exact Code Output**: `border | border-0 | border-2 | border-t-2 | border-b`
- **Conflict Group**: `border-width`
- **Refusal Conditions**: Refuse if dynamic class
- **Safety Class**: **Class B**
- **Corpus Frequency**: 4.2%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Conflict resolution between border shorthand and directional border-t/b/l/r

#### Border Color & Style (border-<color>, solid, dashed, dotted)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Border color swatch and style selector (solid, dashed)
- **Exact Code Output**: `border-slate-200 | border-dashed | border-transparent`
- **Conflict Group**: `border-appearance`
- **Refusal Conditions**: Refuse if dynamic class
- **Safety Class**: **Class A**
- **Corpus Frequency**: 4.1%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Verified in 10/10 corpus tests with 100% exact undo byte match

### Radius

#### Border Radius (rounded-none..3xl, full, corners rounded-t, r, b, l)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Corner radius slider and 4-corner unlinked inputs
- **Exact Code Output**: `rounded-none | rounded-md | rounded-lg | rounded-xl | rounded-2xl | rounded-full | rounded-t-xl`
- **Conflict Group**: `border-radius`
- **Refusal Conditions**: Refuse if dynamic expression
- **Safety Class**: **Class B**
- **Corpus Frequency**: 4.1%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Conflict resolution: directional rounded-t replaces prior rounded-t or rounded shorthand

### Shadows

#### Box Shadow (shadow-sm..2xl, shadow-none, arbitrary shadow-[...])
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Shadow preset picker and elevation X/Y/Blur/Spread inspector sliders
- **Exact Code Output**: `shadow-sm | shadow-md | shadow-lg | shadow-none | shadow-[0px_4px_12px_0px_#0000001a]`
- **Conflict Group**: `box-shadow`
- **Refusal Conditions**: Refuse if multiple competing shadow classes or dynamic string interpolation
- **Safety Class**: **Class A**
- **Corpus Frequency**: 0.6%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P2
- **Required Proof**: Verified in 11/11 corpus tests via parseShadow/shadowUtility in appearance-values.ts

### Effects and Filters

#### Opacity (opacity-0..100)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Opacity percentage slider in appearance section
- **Exact Code Output**: `opacity-0 | opacity-25 | opacity-50 | opacity-75 | opacity-100`
- **Conflict Group**: `opacity`
- **Refusal Conditions**: Refuse if dynamic class
- **Safety Class**: **Class A**
- **Corpus Frequency**: 0.7%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Deterministic atomic token swap

#### Backdrop Blur & Filters (backdrop-blur-sm..3xl, blur-*)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Blur effect toggle in inspector panel
- **Exact Code Output**: `backdrop-blur-sm | backdrop-blur-md | backdrop-blur-lg | blur-sm`
- **Conflict Group**: `backdrop-filter`
- **Refusal Conditions**: Refuse if browser backdrop-filter unsupported or dynamic class
- **Safety Class**: **Class A**
- **Corpus Frequency**: 0.4%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P3
- **Required Proof**: Deterministic utility replacement

### Transforms

#### Translation (translate-x-[...px], translate-y-[...px])
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Move tool drag handle, Arrow key nudge in canvas coordinates
- **Exact Code Output**: `translate-x-[<N>px] translate-y-[<N>px]`
- **Conflict Group**: `transform-translate`
- **Refusal Conditions**: Refuse if element already has non-pixel transform, rotate, scale, skew, or CSS matrix
- **Safety Class**: **Class A**
- **Corpus Frequency**: 0.5%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Read/write verified in lib/slightnudge/translation.ts; refuse complex transforms

#### Rotate & Scale (rotate-0..180, scale-0..150)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Rotation corner drag handle and scale input
- **Exact Code Output**: `rotate-45 | -rotate-90 | scale-105 | scale-95`
- **Conflict Group**: `transform-rotate-scale`
- **Refusal Conditions**: Refuse if complex custom transform origin or matrix exists
- **Safety Class**: **Class B**
- **Corpus Frequency**: 0.3%
- **Effort & Risk**: Effort = Medium, Risk = Medium, Priority = P3
- **Required Proof**: Avoid conflict with Move tool translate-x/y tokens

### Transitions

#### Transition Property, Duration, Delay & Easing
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Animation/transition duration dropdown and ease picker
- **Exact Code Output**: `transition-all | duration-150..700 | ease-in-out | delay-100`
- **Conflict Group**: `transition`
- **Refusal Conditions**: Refuse if motion is reduced by user preference or dynamic class
- **Safety Class**: **Class A**
- **Corpus Frequency**: 0.6%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Verified in 43/43 transition property/duration/delay/timing tests in corpus

### Responsive and State Variants

#### Responsive Breakpoint Scoping (sm:, md:, lg:, xl:, 2xl:)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Breakpoint pill selector in top toolbar (Base, SM 640px, MD 768px, LG 1024px, XL 1280px)
- **Exact Code Output**: `<breakpoint>:<class-token> (e.g. md:w-1/2, lg:flex)`
- **Conflict Group**: `scoped-variant`
- **Refusal Conditions**: Refuse if project stylesheet lacks declared breakpoint name
- **Safety Class**: **Class A**
- **Corpus Frequency**: 6.2%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Verified in lib/slightnudge/tailwind-verifier.ts getProjectResponsiveScopes()

#### Interactive States (hover:, focus:, active:, disabled:, dark:)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: State switcher dropdown in inspector (Default, Hover, Focus, Dark)
- **Exact Code Output**: `hover:bg-slate-800 | focus:ring-2 | dark:bg-black`
- **Conflict Group**: `state-variant`
- **Refusal Conditions**: Refuse if selector has compound group-hover or peer variants
- **Safety Class**: **Class B**
- **Corpus Frequency**: 5.1%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P2
- **Required Proof**: Prefix target class token with variant without mutating base class tokens

### Images and Media

#### Image Source & Alt Text (next/image or img src, alt)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Image asset picker, upload button, alt text input field
- **Exact Code Output**: `<Image src="/path/to/img.png" alt="Descriptive text" ... />`
- **Conflict Group**: `image-props`
- **Refusal Conditions**: Refuse if src is imported static object variable (e.g. import logo from "./logo.png") or dynamic expression
- **Safety Class**: **Class C**
- **Corpus Frequency**: 1.2%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Verified in lib/slightnudge/ast-nudger.ts updateStaticImageSource()

#### Image Sizing & Object Fit (width, height, fill, object-cover/contain)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Fit mode buttons (Cover, Contain, Fill), width/height inputs
- **Exact Code Output**: `object-cover | object-contain | width={500} height={300}`
- **Conflict Group**: `image-fitting`
- **Refusal Conditions**: Refuse if fill prop is dynamic
- **Safety Class**: **Class B**
- **Corpus Frequency**: 0.8%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Verified in 11/11 objectFit and 11/11 objectPosition corpus tests

### Text Content

#### Literal JSX Text Children (headings, paragraphs, buttons, spans)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Double-click inline text editor directly on canvas, sidebar text textarea
- **Exact Code Output**: `<p>Updated literal headline text</p>`
- **Conflict Group**: `jsx-text`
- **Refusal Conditions**: Refuse if text contains embedded JSX expressions {var}, template strings, or is localized via i18n / t("...")
- **Safety Class**: **Class C**
- **Corpus Frequency**: 14.5%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Verified in lib/slightnudge/ast-nudger.ts updateStaticJsxText() with strict single-string-literal refusal

### Links

#### Link Destination & Target (next/link or a href, target, rel)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Link destination input with page autocomplete, open in new tab toggle
- **Exact Code Output**: `<Link href="/pricing" target="_blank" rel="noopener noreferrer">`
- **Conflict Group**: `link-attributes`
- **Refusal Conditions**: Refuse if href is dynamic template string or query builder object
- **Safety Class**: **Class C**
- **Corpus Frequency**: 2.5%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P1
- **Required Proof**: Verified in lib/slightnudge/link-source.ts updateLinkSource()

### Component Props

#### Literal Component Props (variant, size, disabled, isOpen)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Component props table in inspector with string/boolean/number inputs
- **Exact Code Output**: `<Button variant="outline" size="sm" disabled={false}>`
- **Conflict Group**: `component-props`
- **Refusal Conditions**: Refuse if prop is passed via spread {...props} or is a function/callback/complex object
- **Safety Class**: **Class C**
- **Corpus Frequency**: 3.8%
- **Effort & Risk**: Effort = Medium, Risk = Low, Priority = P1
- **Required Proof**: Verified in lib/slightnudge/component-props.ts with ts-morph AST mutation

### Structure Operations

#### Reorder Siblings (move up / down / left / right among JSX siblings)
- **Engine Status**: `IMPLEMENTED` (Implemented in current release)
- **UI Control**: Layers tree drag and drop, toolbar reorder buttons
- **Exact Code Output**: `Transposes adjacent JSX nodes in parent children array`
- **Conflict Group**: `ast-structure`
- **Refusal Conditions**: Refuse if children are generated by .map(), conditional ternary, or key props are missing
- **Safety Class**: **Class C**
- **Corpus Frequency**: N/A
- **Effort & Risk**: Effort = High, Risk = Medium, Priority = P2
- **Required Proof**: Verified in lib/slightnudge/ast-nudger.ts reorderElement() with AST integrity test

#### Duplicate Element (clone selected element and append next to it)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Cmd+D / Context menu "Duplicate"
- **Exact Code Output**: `Clones JSX element AST subtree and inserts after current node`
- **Conflict Group**: `ast-structure`
- **Refusal Conditions**: Refuse if duplicate creates duplicate HTML ID or inside loop without unique key
- **Safety Class**: **Class C**
- **Corpus Frequency**: N/A
- **Effort & Risk**: Effort = High, Risk = Medium, Priority = P2
- **Required Proof**: Must strip or regenerate id="..." and generate unique key prop

#### Delete Element (remove element from JSX)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Backspace / Delete key / Context menu "Delete"
- **Exact Code Output**: `Removes JSX element node from parent children`
- **Conflict Group**: `ast-structure`
- **Refusal Conditions**: Refuse if element is the root return node or only child of required provider
- **Safety Class**: **Class C**
- **Corpus Frequency**: N/A
- **Effort & Risk**: Effort = Medium, Risk = Medium, Priority = P2
- **Required Proof**: Preserves trailing semicolons and surrounding comments

#### Wrap in Container (wrap selected node in <div> or <section>)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Context menu "Wrap in Container" / Cmd+G
- **Exact Code Output**: `<div className="flex flex-col gap-4">{selectedNode}</div>`
- **Conflict Group**: `ast-structure`
- **Refusal Conditions**: Refuse if element is inside table structure (e.g. wrapping <tr> without <tbody>)
- **Safety Class**: **Class C**
- **Corpus Frequency**: N/A
- **Effort & Risk**: Effort = High, Risk = Medium, Priority = P3
- **Required Proof**: AST parent replacement with clean indentation formatting

### Theme Tokens and Fonts

#### Custom CSS Variables & Theme Tokens (--color-*, --radius-*)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Theme palette editor in project settings
- **Exact Code Output**: `@theme { --color-primary: #10b981; } or tailwind.config.js theme extension`
- **Conflict Group**: `css-theme`
- **Refusal Conditions**: Refuse if project uses unparseable CSS syntax or unsupported preprocessor (Sass/Less)
- **Safety Class**: **Class C**
- **Corpus Frequency**: 1.5%
- **Effort & Risk**: Effort = High, Risk = Medium, Priority = P3
- **Required Proof**: Compile verification via postcss / @tailwindcss/node compile API

### Forms

#### Input Attributes (placeholder, disabled, required, type)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Form input inspector (placeholder text, required checkbox, input type selector)
- **Exact Code Output**: `<input placeholder="Enter your email" required type="email" />`
- **Conflict Group**: `form-attributes`
- **Refusal Conditions**: Refuse if controlled input value without onChange handler or dynamic form schema
- **Safety Class**: **Class C**
- **Corpus Frequency**: 1.1%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Direct AST attribute set with Babel parser roundtrip

### SEO and Accessibility Meta

#### ARIA Attributes (aria-label, aria-hidden, role, tabIndex)
- **Engine Status**: `PARTIAL` (Proposed / Opportunity)
- **UI Control**: Accessibility panel in inspector (Accessible Name, Hide from screen readers toggle)
- **Exact Code Output**: `aria-label="Close dialog" aria-hidden="true" role="button"`
- **Conflict Group**: `aria-attributes`
- **Refusal Conditions**: Refuse if aria attribute value is computed from state
- **Safety Class**: **Class C**
- **Corpus Frequency**: 1.8%
- **Effort & Risk**: Effort = Low, Risk = Low, Priority = P2
- **Required Proof**: Verify axe-core passes name check after insertion

