# Brew Document Schema Analysis

## MongoDB document fields

The Mongoose `HomebrewSchema` is defined in `server/homebrew.model.js`. Its fields include:

| Field | Type or purpose |
|---|---|
| `shareId`, `editId`, `googleId` | String identifiers; share/edit IDs are indexed |
| `title`, `description` | Strings |
| `text`, `textBin` | Source text and compressed Buffer |
| `pageCount` | Number |
| `tags`, `systems`, `authors`, `invitedAuthors` | String arrays |
| `lang`, `renderer` | Strings |
| `published` | Boolean |
| `thumbnail` | String |
| `createdAt`, `updatedAt`, `lastViewed` | Dates |
| `views`, `version` | Numbers |
| `lock` | Object |

The schema disables Mongoose's `versionKey`. A `pre('save')` hook compresses `text` into `textBin`; `HomebrewModel.get()` inflates it when loading.

Several editor properties, including `style`, `snippets`, `theme`, and page-size settings, are not stored as independent MongoDB fields. Relevant values are merged into the text's YAML metadata by `mergeBrewText()` in `server/homebrew.api.js`.

## Validation

There is no centralized validator for the complete brew document:

- Mongoose supplies type casting and schema behavior for declared fields.
- `server/homebrew.api.js` validates ID formats, edit access, version consistency, and the text hash during updates.
- Client-side editor validation is primarily for editing feedback. It does not validate a new structured object array on the server.
- `excludePropsFromUpdate()` currently omits only `_id`, `views`, and `lastViewed`; it is not a complete allowlist of client-updatable fields.
- `server/app.js` parses JSON requests with a 25 MB body limit.

Consequently, a `pageObjects` array should be validated explicitly on the server before it is merged into a brew or saved.

## Create and update paths

### New brew

1. `client/homebrew/pages/newPage/newPage.jsx` sends the new brew to `POST /api`.
2. The route in `server/homebrew.api.js` applies defaults from `server/brewDefaults.js`, merges text/style/metadata, creates a `HomebrewModel`, and saves it.
3. If the brew is saved to Google Drive, the Drive document is created and the MongoDB document is saved as a stub without the text fields.

### Existing brew

1. `client/homebrew/pages/editPage/editPage.jsx` gzip-compresses the brew and sends it to `PUT /api/update/:id`.
2. The route loads the current brew and calls `updateBrew()` in `server/homebrew.api.js`.
3. The update path checks version and text hash, merges client fields into the loaded brew, reconstructs the text, and saves through Mongoose.

The JSON body parser and request limit are configured in `server/app.js`.

### Google Drive-backed brew

Google Drive read/write operations are in `server/googleActions.js`. The Drive file stores the brew's text content, while MongoDB stores a stub. `excludeStubProps()` removes `text` and `textBin`; the remaining stub fields stay in MongoDB.

A separate `pageObjects` field should therefore be stored on the MongoDB document/stub. It will not be included in the Drive text automatically. Preserve it in the stub during Google/Mongo merges, and do not rely on Google Drive text serialization for its persistence.

## Safest approach for adding `pageObjects`

1. **Declare a typed field in the model.** Add `pageObjects` to `HomebrewSchema` in `server/homebrew.model.js`, with a default of `[]`. Prefer a subdocument schema with known fields—such as `id`, `page`, `type`, geometry, and content/source—over an unrestricted `Mixed` array.
2. **Supply defaults for new and existing brews.** Add `pageObjects: []` to the relevant defaults in `server/brewDefaults.js`. The load path applies `DEFAULT_BREW_LOAD` to fill missing properties on older documents.
3. **Validate server-side.** Before merging client data in `updateBrew()`, check that `pageObjects` is an array and validate each object's type, ID, page number, coordinate and size values, and allowed properties. Bound the number of objects and string sizes. Reject invalid data with a clear 4xx response.
4. **Constrain client-updatable fields.** The current omission-based `excludePropsFromUpdate()` does not define a safe update allowlist. Add targeted validation for `pageObjects` and avoid accepting unvalidated arbitrary nested data.
5. **Preserve Google-backed data.** Keep `pageObjects` in the MongoDB stub during Google save/update operations and ensure it survives the stub/Drive merge. Do not expect `mergeBrewText()` to serialize it.
6. **Preserve clone behavior if desired.** The `/new/:id` handler in `server/page-routes.js` builds a clone from a selected set of fields. Add `pageObjects` there if cloned brews should inherit page objects.
7. **Consider API projections.** The `/metadata/:id` response in `server/app.js` returns a selected set of fields. Include `pageObjects` only if that endpoint is intended to expose them.
8. **Add focused tests.** Extend `server/homebrew.api.spec.js` to cover valid persistence, old documents defaulting to an empty array, invalid objects being rejected, and preservation on Google-backed stubs.

This keeps page objects as structured document data and leaves the existing Markdown text and rendering pipeline intact.
