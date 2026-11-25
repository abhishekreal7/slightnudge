# Operation registry

The independent Babel inventory lists 720 JSX declarations across 34 files, including repeated options, native links, templates, product chrome, and legacy branches. It is a source inventory. Individual visibility and wiring are only confirmed where called out below. The [raw inventory](evidence/ui-inventory.json) records the file, line, tag, label expression, disabled expression and handlers for every match.

| ID | Entry point | Client / route | Engine or effect | Status |
|---|---|---|---|---|
| SEL | Canvas click, hover, Layers | SourceProjectCanvas bridge | Instrumented source selection and rect | Real; scope measured separately |
| STYLE | Formatting toolbar, right dock and inspector | updateStyle → previewEditAPI → POST preview | updateStaticTailwindClass, utility verification | Context-dependent draft |
| SIZE | Constraints, resize handles and keyboard | triggerBackendPreview → preview style | maxWidth token; rendered width check for admitted gesture | Context-dependent draft |
| MOVE | Drag selection and flow nudge | triggerBackendPreview → preview move/nudge | nudgeElement, translation or spacing tokens | Context-dependent draft |
| ORDER | Layer order and flow reorder | triggerBackendPreview → preview reorder | reorderElement | Context-dependent draft |
| PARENT | Destination picker | triggerBackendPreview → preview reparent | moveIntoContainer | Context-dependent draft |
| COPY | Duplicate or keyboard shortcut | preview duplicate | duplicateElement | Context-dependent draft |
| DELETE | Delete or keyboard shortcut | preview delete | deleteElement | Context-dependent draft |
| WRAP | Wrap in container | preview wrap | wrapElement | Context-dependent draft |
| TEXT | Edit text or inline editing | preview text / component | updateStaticJsxText or component prop mutation | Context-dependent draft |
| IMAGE | Source, description and framing | preview image, image-source or style | updateAdvancedImage, updateStaticImageSource or utility mutation | Context-dependent draft |
| ACTION | Link destination, target, button type and disabled | preview action | updateActionSource | Context-dependent draft |
| ICON | Shape and icon properties | preview icon | replaceLucideSource or updateIconSource | Context-dependent draft |
| PROPS | Component props and scope | preview component | mapped caller or definition mutation | Context-dependent draft |
| SAVE | Save button, keyboard | apply or change-set route | Reviewed source write and receipts | Real; browser cycle sampled |
| UNDO | Undo, Redo, History | draft cursor or Undo route | Draft replay or reviewed inverse | Context-dependent |
| DISCARD | Discard draft | discard and bridge restore | Studio state and preview cleanup | UI and preview state |
| PAGES | Left dock and project navigation | page selection / Link | source iframe route or application navigation | Real; navigation sampled |
| MODE | Edit/Browse, panels, scroll, fit, canvas zoom | state and bridge commands | Presentation only; full view skips CanvasStage | UI-only/conditional |
| ASSETS | Left dock templates | LeftToolDock static cards | No insertion handler on the listed templates | Unwired-looking affordance |
| ERASER | Reserved state in EditorWorkspace | none found in EditorWorkspace | no visible entry or source call established | Unverified feature |
| WEB | Home, Guide, Pricing, Workspace, editor return | Next Link | canonical routes and project setup | Real; sampled |

[Preview dispatch locations](evidence/preview-dispatch.json) · [Browser navigation evidence](evidence/navigation.json)

Open for completion: transitive resolution and runtime visibility of every generated control, nested component option, and keyboard binding.
