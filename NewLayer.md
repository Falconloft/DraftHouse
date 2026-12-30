# BrewRenderer Page Structure and Overlay Proposal

## Page React Component

The component responsible for an individual page is `BrewPage`:

[BrewRenderer.jsx, lines 40–82](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:40)

It creates a page DOM element with:

- page number and ID
- page styles
- optional page attributes
- a `.columnWrapper`
- rendered Markdown HTML

## Where `.page` Is Created

The real `.page` element is created at [BrewRenderer.jsx, line 79](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:79):

```jsx
return (
  <div
    className={props.className}
    id={`p${props.index + 1}`}
    data-index={props.index}
    ref={pageRef}
    style={props.style}
    {...props.attributes}
  >
    <div
      className="columnWrapper"
      dangerouslySetInnerHTML={{ __html: cleanText }}
    />
  </div>
);
```

The page class is supplied by `renderPage()`:

- Legacy: `"page phb"` at [BrewRenderer.jsx, line 184](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:184)
- V3: `"page"` plus optional page attributes/classes at [BrewRenderer.jsx, line 217](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:217)

`renderPage()` is called by `renderPages()` at [BrewRenderer.jsx, lines 221–240](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:221).

While the iframe is mounting, a dummy `.page` is created separately at [BrewRenderer.jsx, line 159](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:159) and displayed at [BrewRenderer.jsx, lines 308–314](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:308).

## Parent Containers

The hierarchy is:

```text
<Frame id="BrewRenderer">
  <div class="brewRenderer">
    <div class="pages">
      <div class="page" id="p1">
        <div class="columnWrapper">
          Rendered page content
        </div>
      </div>
    </div>
  </div>
</Frame>
```

The enclosing iframe is created with `react-frame-component` at [BrewRenderer.jsx, line 326](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:326).

The `.brewRenderer` element is at [BrewRenderer.jsx, line 331](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:331).

The `.pages` container is created at [BrewRenderer.jsx, line 342](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:342). It is where `renderedPages` is inserted:

```jsx
<div className={`pages ...`}>
  {renderedPages}
</div>
```

## Markdown Content Parent

The immediate parent of rendered Markdown is `.columnWrapper`.

It is created in `BrewPage` at [BrewRenderer.jsx, line 80](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:80):

```jsx
<div
  className="columnWrapper"
  dangerouslySetInnerHTML={{ __html: cleanText }}
/>
```

The Markdown becomes HTML before reaching `BrewPage`:

- Legacy: `MarkdownLegacy.render()` at [BrewRenderer.jsx, line 182](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:182)
- V3: `hbfm.render()` at [BrewRenderer.jsx, line 215](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx:215)

`cleanText` is then sanitized by [safeHTML.js](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/safeHTML.js).

## Least-Invasive Overlay

The least invasive change is to add a sibling after `.columnWrapper` inside `BrewPage`:

```jsx
return (
  <div
    className={props.className}
    id={`p${props.index + 1}`}
    data-index={props.index}
    ref={pageRef}
    style={props.style}
    {...props.attributes}
  >
    <div
      className="columnWrapper"
      dangerouslySetInnerHTML={{ __html: cleanText }}
    />

    <div className="pageObjectLayer">
      {props.objects?.map((object) => (
        <div
          key={object.id}
          className="pageObject"
          style={{
            left: object.x,
            top: object.y,
            width: object.width,
            height: object.height,
            zIndex: object.zIndex,
          }}
        >
          {/* image, text, or shape */}
        </div>
      ))}
    </div>
  </div>
);
```

Add the following position styling in [brewRenderer.less](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.less):

```less
.page {
  position : relative;
}

.pageObjectLayer {
  position       : absolute;
  inset          : 0;
  pointer-events : none;
  z-index        : 10;
}

.pageObject {
  position       : absolute;
  pointer-events : auto;
  cursor         : move;
}
```

This approach:

- leaves `.columnWrapper` and all existing Markdown DOM unchanged
- keeps object coordinates relative to the physical `.page`
- allows object dragging with pointer event handlers
- preserves existing theme and iframe behavior
- hides the object layer or editing controls through `@media print` if necessary

`renderPage()` should pass only objects belonging to that page:

```jsx
objects={props.pageObjects?.filter((object) => object.page === index + 1)}
```

No files were modified to produce this proposal.
