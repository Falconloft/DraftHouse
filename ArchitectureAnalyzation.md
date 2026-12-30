# DraftHouse Architecture Analysis

## Architecture Overview

```text
Browser
  index.html
    -> client/homebrew/main.jsx
    -> client/homebrew/homebrew.jsx
    -> route-specific page components
    -> EditorPage or SharePage
    -> BrewRenderer iframe

Express server
  server.js
    -> server/app.js
    -> server/page-routes.js
    -> server/homebrew.api.js
    -> MongoDB / Google Drive
```

## Frontend Entry Point

The browser entry point is [index.html](/home/ablc/projects/homebrewery/index.html).

It provides the React root element:

```html
<main id="reactRoot"></main>
```

It also receives `window.__INITIAL_PROPS__`, sets the browser title, and loads [client/homebrew/main.jsx](/home/ablc/projects/homebrewery/client/homebrew/main.jsx) for normal application routes. It loads [client/admin/main.jsx](/home/ablc/projects/homebrewery/client/admin/main.jsx) for `/admin` routes.

The React bootstrap is [client/homebrew/main.jsx](/home/ablc/projects/homebrewery/client/homebrew/main.jsx). It obtains the server-injected properties and mounts:

```text
<Homebrew {...props} />
```

into `reactRoot`.

The top-level React application and route map are in [client/homebrew/homebrew.jsx](/home/ablc/projects/homebrewery/client/homebrew/homebrew.jsx). It maps routes to:

- [HomePage](/home/ablc/projects/homebrewery/client/homebrew/pages/homePage/homePage.jsx)
- [EditPage](/home/ablc/projects/homebrewery/client/homebrew/pages/editPage/editPage.jsx)
- [NewPage](/home/ablc/projects/homebrewery/client/homebrew/pages/newPage/newPage.jsx)
- [SharePage](/home/ablc/projects/homebrewery/client/homebrew/pages/sharePage/sharePage.jsx)
- [UserPage](/home/ablc/projects/homebrewery/client/homebrew/pages/userPage/userPage.jsx)
- [VaultPage](/home/ablc/projects/homebrewery/client/homebrew/pages/vaultPage/vaultPage.jsx)
- [AccountPage](/home/ablc/projects/homebrewery/client/homebrew/pages/accountPage/accountPage.jsx)
- [ErrorPage](/home/ablc/projects/homebrewery/client/homebrew/pages/errorPage/errorPage.jsx)

The router receives server-injected configuration, account data, brew data, theme data, and metadata.

## Backend Entry Point

The executable Node.js entry point is [server.js](/home/ablc/projects/homebrewery/server.js).

It:

1. Determines whether the local environment needs Vite middleware.
2. Connects to MongoDB through [server/db.js](/home/ablc/projects/homebrewery/server/db.js).
3. Calls `createApp()` from [server/app.js](/home/ablc/projects/homebrewery/server/app.js).
4. Starts the Express listener on the configured port.

The primary Express application is [server/app.js](/home/ablc/projects/homebrewery/server/app.js).

It composes:

- Vite development middleware
- compressed static assets
- content negotiation
- JSON and cookie parsing
- SSL middleware
- CORS
- account authentication
- API routers
- page routes
- server-side HTML/injected-property rendering
- error handling

Server-rendered page loading and route metadata are in [server/page-routes.js](/home/ablc/projects/homebrewery/server/page-routes.js).

It prepares:

- home and legacy pages
- changelog and FAQ
- migration guide
- edit, new, share, account, and vault pages
- Open Graph metadata
- initial brew properties

The main brew API is [server/homebrew.api.js](/home/ablc/projects/homebrewery/server/homebrew.api.js).

It provides:

- brew creation
- brew loading
- brew updates
- brew deletion
- theme-bundle assembly
- metadata/style merging
- Google/MongoDB storage coordination

The MongoDB model is [server/homebrew.model.js](/home/ablc/projects/homebrewery/server/homebrew.model.js).

Google Drive integration is in [server/googleActions.js](/home/ablc/projects/homebrewery/server/googleActions.js). Vault discovery is in [server/vault.api.js](/home/ablc/projects/homebrewery/server/vault.api.js).

## Editor Component

The central editor state coordinator is [client/homebrew/pages/basePages/editPage/editorPage.jsx](/home/ablc/projects/homebrewery/client/homebrew/pages/basePages/editPage/editorPage.jsx).

It owns:

- `currentBrew`
- unsaved-change state
- autosave state
- save history
- theme bundle state
- HTML validation state
- Google storage selection
- editor/renderer page synchronization

It passes the brew to:

- [client/homebrew/editor/editor.jsx](/home/ablc/projects/homebrewery/client/homebrew/editor/editor.jsx)
- [client/homebrew/brewRenderer/brewRenderer.jsx](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx)

The concrete edit-page implementation is [client/homebrew/pages/editPage/editPage.jsx](/home/ablc/projects/homebrewery/client/homebrew/pages/editPage/editPage.jsx). It gzip-compresses a brew and sends updates to `/api/update/:id`.

The concrete new-brew implementation is [client/homebrew/pages/newPage/newPage.jsx](/home/ablc/projects/homebrewery/client/homebrew/pages/newPage/newPage.jsx). It saves a new brew through `/api`.

The editor tab and layout component is [client/homebrew/editor/editor.jsx](/home/ablc/projects/homebrewery/client/homebrew/editor/editor.jsx).

It manages:

- text view
- CSS style view
- metadata view
- snippet view
- settings view
- source/preview navigation

The actual CodeMirror implementation is [client/components/codeEditor/codeEditor.jsx](/home/ablc/projects/homebrewery/client/components/codeEditor/codeEditor.jsx).

It provides:

- Markdown/CSS language modes
- syntax highlighting
- undo and redo
- page folding
- cursor and visible-page tracking
- editor settings

Supporting editor components include:

- [client/homebrew/editor/metadataEditor/metadataEditor.jsx](/home/ablc/projects/homebrewery/client/homebrew/editor/metadataEditor/metadataEditor.jsx)
- [client/homebrew/editor/snippetbar/snippetbar.jsx](/home/ablc/projects/homebrewery/client/homebrew/editor/snippetbar/snippetbar.jsx)
- [client/homebrew/editor/settingsEditor/settingsEditor.jsx](/home/ablc/projects/homebrewery/client/homebrew/editor/settingsEditor/settingsEditor.jsx)

## Page Rendering Component

The primary page rendering component is [client/homebrew/brewRenderer/brewRenderer.jsx](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx).

It is mounted on:

- the edit page
- the share page
- documentation/home pages

Its nested `BrewPage` component:

- creates each `.page`
- sanitizes parsed HTML
- inserts it into `.columnWrapper`
- reports visible and centered pages through `IntersectionObserver`

The renderer also:

- splits text on page breaks
- separates Legacy and V3 behavior
- loads theme CSS
- injects custom brew CSS
- handles page attributes and page templates
- renders inside a sandboxed iframe
- tracks zoom and spread modes

The iframe layout and print rules are in [client/homebrew/brewRenderer/brewRenderer.less](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.less).

### Rendering Paths

Legacy Markdown uses [shared/markdownLegacy.js](/home/ablc/projects/homebrewery/shared/markdownLegacy.js).

V3 Markdown uses `marked-hbfm`, invoked from [BrewRenderer](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx).

Generated HTML is sanitized by [client/homebrew/brewRenderer/safeHTML.js](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/safeHTML.js).

Theme loading and parsing utilities are in [shared/helpers.js](/home/ablc/projects/homebrewery/shared/helpers.js). That file also:

- splits embedded metadata and CSS
- serializes snippets
- merges metadata and CSS
- fetches theme bundles
- performs browser print preparation

Theme inheritance is assembled by `getThemeBundle()` in [server/homebrew.api.js](/home/ablc/projects/homebrewery/server/homebrew.api.js).

Theme CSS and assets are compiled and copied by [vitePlugins/generateAssetsPlugin.js](/home/ablc/projects/homebrewery/vitePlugins/generateAssetsPlugin.js). Theme source is under [themes/](/home/ablc/projects/homebrewery/themes/).

The iframe uses `react-frame-component`, making [BrewRenderer](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx) the boundary between application React and the isolated document DOM.

## PDF Rendering and Export Components

This application does not contain a server-side PDF renderer.

PDF/export is implemented through the browser print pipeline:

```text
PrintNavItem
  -> printCurrentBrew()
  -> eager-load lazy images
  -> window.frames.BrewRenderer.contentWindow.print()
  -> browser print dialog
  -> Save as PDF
```

The UI entry point is [client/homebrew/navbar/print.navitem.jsx](/home/ablc/projects/homebrewery/client/homebrew/navbar/print.navitem.jsx).

It calls `printCurrentBrew()` from [shared/helpers.js](/home/ablc/projects/homebrewery/shared/helpers.js).

The print function:

1. Dispatches `print:startprep`.
2. Finds lazy images in the iframe.
3. Changes them to eager loading.
4. Waits for image completion.
5. Calls the iframe window's native `print()` method.
6. Forces DOM reflow.
7. Dispatches `print:finishedprep`.

Print-specific CSS is in [client/homebrew/brewRenderer/brewRenderer.less](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.less). It:

- hides toolbar controls
- hides header navigation
- removes preview overflow and padding
- removes page shadows
- forces 100% page zoom
- presents pages in print layout

The share page can invoke the same print flow through [client/homebrew/pages/sharePage/sharePage.jsx](/home/ablc/projects/homebrewery/client/homebrew/pages/sharePage/sharePage.jsx). The edit page includes the print control in [client/homebrew/pages/basePages/editPage/editorPage.jsx](/home/ablc/projects/homebrewery/client/homebrew/pages/basePages/editPage/editorPage.jsx).

The browser, not Node.js or Express, generates the PDF. Theme CSS and the rendered iframe DOM determine the final output.

## Save and Load Connection

When editing:

1. [CodeEditor](/home/ablc/projects/homebrewery/client/components/codeEditor/codeEditor.jsx) emits text/style/metadata changes.
2. [Editor](/home/ablc/projects/homebrewery/client/homebrew/editor/editor.jsx) forwards them through `onBrewChange`.
3. [EditorPage](/home/ablc/projects/homebrewery/client/homebrew/pages/basePages/editPage/editorPage.jsx) updates React state and autosaves.
4. [EditPage](/home/ablc/projects/homebrewery/client/homebrew/pages/editPage/editPage.jsx) gzip-compresses the brew and calls `/api/update/:id`.
5. [homebrew.api.js](/home/ablc/projects/homebrewery/server/homebrew.api.js) validates and applies the update.
6. [homebrew.model.js](/home/ablc/projects/homebrewery/server/homebrew.model.js) compresses text and stores or updates MongoDB state.
7. A live-update event notifies other open views.

When loading:

1. [page-routes.js](/home/ablc/projects/homebrewery/server/page-routes.js) or [homebrew.api.js](/home/ablc/projects/homebrewery/server/homebrew.api.js) finds the brew.
2. MongoDB and/or Google Drive content is merged.
3. Metadata and CSS blocks are split.
4. Initial properties are injected into [index.html](/home/ablc/projects/homebrewery/index.html).
5. [Homebrew](/home/ablc/projects/homebrewery/client/homebrew/homebrew.jsx) mounts the route component.
6. [BrewRenderer](/home/ablc/projects/homebrewery/client/homebrew/brewRenderer/brewRenderer.jsx) fetches the theme bundle and renders pages.

## Complete Request-to-PDF Flow

```text
Browser request
  -> server.js
  -> server/app.js
  -> page-routes.js or homebrew.api.js
  -> MongoDB / Google Drive
  -> split text, style, and metadata
  -> window.__INITIAL_PROPS__
  -> index.html
  -> main.jsx
  -> homebrew.jsx
  -> EditPage or SharePage
  -> EditorPage state
  -> theme bundle loading
  -> BrewRenderer
  -> Legacy/marked-hbfm parsing
  -> safe HTML in iframe
  -> printCurrentBrew
  -> browser print dialog
  -> PDF
```
