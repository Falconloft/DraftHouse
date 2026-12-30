# Page Object Rendering Implementation

## Files modified

- `client/homebrew/brewRenderer/brewRenderer.jsx`
  - Added a `pageObjects` default to `BrewRenderer`.
  - Added `BrewPage` rendering for a sibling `pageObjectLayer` after `.columnWrapper`.
  - Filtered objects by 1-based page number before passing them to `BrewPage`.
  - Rendered text boxes, images, and simple rect/ellipse/line shapes.
  - Added null/array guards for backward compatibility with older brews.
  - Added rerendering when `pageObjects` changes.
- `client/homebrew/brewRenderer/brewRenderer.less`
  - Made `.page` a positioned container.
  - Added absolute, non-interactive `.pageObjectLayer` and `.pageObject` styles.
  - Added text, image, and shape presentation styles.
- `client/homebrew/pages/basePages/editPage/editorPage.jsx`
  - Passed `currentBrew.pageObjects` into `BrewRenderer`.
  - No editor or interaction behavior was changed.
- `client/homebrew/pages/sharePage/sharePage.jsx`
  - Passed `currentBrew.pageObjects` into `BrewRenderer`.

## Overlay behavior

Each rendered `.page` now contains:

1. Existing `.columnWrapper` Markdown content.
2. A sibling `.pageObjectLayer`.
3. Absolute `.pageObject` elements for objects whose `page` equals the page number.

Coordinates use the normalized document values:

- `left` and `top` use `x * 100%` and `y * 100%`.
- `width` and `height` use `width * 100%` and `height * 100%`.
- `rotation` is applied as a CSS transform.
- `zIndex` and the `visible` flag are honored.

The layer and objects use `pointer-events: none`, so this implementation does not add dragging, selection, resize handles, or object creation behavior.

## Object types

- Text objects render as an overflow-hidden flex container with configured font, color, alignment, vertical alignment, and padding.
- Image objects render as non-interactive `<img>` elements with alt text and the configured object fit.
- Shape objects render as non-scaling SVG elements supporting rectangles, ellipses, and lines.

## Validation

- `npm run build` — passed.
- `npm test -- tests/routes/static-pages.test.js tests/html/safeHTML.test.js` — passed, 14 tests.
- `npx stylelint client/homebrew/brewRenderer/brewRenderer.less` — passed.
- `npx eslint client/homebrew/brewRenderer/brewRenderer.jsx client/homebrew/pages/basePages/editPage/editorPage.jsx client/homebrew/pages/sharePage/sharePage.jsx` — 0 errors; existing and new warnings remain for key spacing, max-depth, and file size.
- `git diff --check` — passed.
