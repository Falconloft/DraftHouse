# Phase One: PageObject Persistence File Inventory

## Scope

This inventory covers storage, save, load, and defaults for `pageObjects`. It excludes rendering, user interface, drag-and-drop, and selection behavior.

## Required production changes

1. **`server/homebrew.model.js` — schema storage**
   - Define the PageObject subdocument schema(s).
   - Add `pageObjects` as an array on `HomebrewSchema`, with a default and Mongoose validation.
   - The existing `pre('save')` hook compresses only `text`; a separate structured field will be stored as a normal MongoDB field.

2. **`server/brewDefaults.js` — defaults**
   - Add `pageObjects: []` to `DEFAULT_BREW`.
   - `DEFAULT_BREW_LOAD` inherits from `DEFAULT_BREW`, so old brews receive the empty-array fallback as well.

3. **`server/homebrew.api.js` — server save/load and validation**
   - Validate `pageObjects` at the API boundary for both `newBrew()` and `updateBrew()`.
   - The create path constructs and saves a `HomebrewModel`; the update path merges client properties into the loaded brew and saves it.
   - `getBrew()` loads the Mongo document and applies `DEFAULT_BREW_LOAD`.
   - Google-backed brews retain a MongoDB stub. `excludeStubProps()` removes only `text` and `textBin`, so `pageObjects` remains on the stub. Google Drive operations write text and selected metadata, not arbitrary brew fields; no `server/googleActions.js` change is required for MongoDB persistence.

## Conditional persistence paths

4. **`server/page-routes.js` — cloning**
   - The `/new/:id` route explicitly selects fields for a cloned brew. Add `pageObjects` if clones should retain the source brew's objects.

5. **`client/homebrew/pages/basePages/editPage/editorPage.jsx` — local draft recovery**
   - New-brew local recovery stores text, style, snippets, and selected metadata, but not arbitrary brew fields. Add local-storage save/load/clear handling if unsaved page objects must survive a browser reload.

## Files that do not need changes for server persistence

- `client/homebrew/pages/newPage/newPage.jsx` and `client/homebrew/pages/editPage/editPage.jsx` pass the brew object to the server. They already transmit its fields, so no change is needed for `pageObjects`.
- The existing full-brew load paths return the document. The metadata-only endpoint in `server/app.js` is not the full brew load path and need not expose page objects.
- `server/googleActions.js` does not serialize arbitrary brew properties to Drive. The structured field is retained in the MongoDB stub.

## Recommended tests

- Extend `server/homebrew.api.spec.js` to cover create/update persistence, defaults for old brews, invalid objects, and retention on Google-backed MongoDB stubs.
- If clone inheritance is supported, add coverage for the `/new/:id` projection.
- If local draft recovery is included, add coverage for the `EditorPage` local-storage save/load behavior.

No rendering, UI, drag-and-drop, or selection files are part of this persistence-only scope.

## Per-file implementation assessment

### Required production changes

#### `server/homebrew.model.js`

- **Change required:** Define the typed PageObject subdocument schemas and add `pageObjects` to `HomebrewSchema` with an empty-array default, field validators, type/payload validation, and array-level limits.
- **Why:** This is the MongoDB schema. Without a declared field, Mongoose strict schema behavior can discard undeclared object data rather than persisting it.
- **Implementation risk:** Moderate. Nested validators and conditional payload rules must match the chosen data shape. Mongoose validation errors need to be handled clearly. Keep object-level validation bounded to avoid unexpectedly expensive document validation.
- **Backward compatibility:** Low risk if additive. Existing documents need no migration; documents without the field should load as an empty array. Avoid making any existing brew fields newly required. Existing stored `pageObjects` must not be silently rewritten when an editor omits the field.

#### `server/brewDefaults.js`

- **Change required:** Add an empty `pageObjects` default to `DEFAULT_BREW`; `DEFAULT_BREW_LOAD` inherits from it.
- **Why:** New editor state gets a consistent value, and older brews have the field when loaded through the existing defaults path.
- **Implementation risk:** Low. These defaults are shared by client and server code. As with other array defaults, avoid mutating the shared default array in place; initialize or update page objects immutably.
- **Backward compatibility:** Low risk. Old brews behave as if they have no page objects. The default does not require a database backfill; it does not necessarily persist an empty array until the document is saved.

#### `server/homebrew.api.js`

- **Change required:** Validate `pageObjects` on both create and update requests before saving. Ensure invalid data results in a clear client error. Preserve the field when saving a Google-backed brew's MongoDB stub.
- **Why:** The create and update handlers are the server write boundary. Mongoose checks document shape, but API-level validation is needed for constraints such as image source policy and useful request errors. The current update merge naturally carries a supplied field, while the existing stub exclusion leaves it in MongoDB.
- **Implementation risk:** Moderate. Validation must run consistently for both paths and must not drop existing objects when an older client omits the field. Update requests use version checks, but object validation should not rely on the text hash because page objects are separate from text.
- **Backward compatibility:** Low to moderate. Existing clients that omit `pageObjects` should continue to save text and other fields without clearing stored objects. New invalid object payloads will be rejected, which is an intentional new constraint. Google-backed brews should retain objects in MongoDB; they will not be embedded in the Drive text.

### Conditional production changes

#### `server/page-routes.js`

- **Change required:** Add `pageObjects` to the explicit field selection in the `/new/:id` clone path if clone operations are expected to copy objects.
- **Why:** The clone route constructs a new brew from selected fields, so fields not selected there are intentionally omitted.
- **Implementation risk:** Low. The main concern is accidentally copying fields that should be private or keeping source object IDs that are required to be unique within the destination brew. If IDs are unique per brew, regenerate IDs on clone.
- **Backward compatibility:** Low. Existing clones remain unchanged if this is omitted. Enabling inheritance changes clone behavior only for brews containing page objects.

#### `client/homebrew/pages/basePages/editPage/editorPage.jsx`

- **Change required:** If unsaved new-brew drafts must recover page objects after a browser reload, include them in local draft persistence and restore them with an empty-array fallback. Clear the stored data after a successful save along with the other draft fields.
- **Why:** This component's local-storage recovery currently saves text, style, snippets, and selected metadata, not arbitrary fields in `currentBrew`.
- **Implementation risk:** Moderate. Local storage has finite capacity, and serialization/parsing failures should not silently lose a draft. Use a distinct key or a versioned draft structure, and handle drafts created before the new field existed.
- **Backward compatibility:** Low if the load path treats a missing key/property as `[]`. Existing local drafts should continue to restore as before. Large object arrays may approach browser storage limits.

### Files identified as not needing production changes

#### `client/homebrew/pages/newPage/newPage.jsx`

- **Change required:** None for server persistence.
- **Why:** It submits the brew object to `POST /api`; once `pageObjects` is present in the brew state, this wrapper transmits it.
- **Implementation risk:** None for this field, provided the shared default includes an empty array.
- **Backward compatibility:** No change means existing new-brew behavior remains intact.

#### `client/homebrew/pages/editPage/editPage.jsx`

- **Change required:** None for server persistence.
- **Why:** It serializes and gzip-compresses the complete brew object before sending the update request; it does not pick a restricted set of fields.
- **Implementation risk:** None specific to this field. The request size may increase with large object arrays, so server limits and schema bounds should be chosen together.
- **Backward compatibility:** Existing saved brews and clients that omit the field continue to use the existing request flow.

#### `server/app.js`

- **Change required:** None for full-brew persistence or loading. The metadata-only endpoint should remain limited unless there is a separate requirement to expose page objects there.
- **Why:** Full-brew routes already pass the brew object; the metadata endpoint is intentionally a projection of selected metadata fields.
- **Implementation risk:** Adding page objects to public metadata would unnecessarily enlarge and change that response.
- **Backward compatibility:** Keeping the projection unchanged preserves its existing response contract.

#### `server/googleActions.js`

- **Change required:** None for MongoDB-stub persistence.
- **Why:** Google Drive operations write text and explicitly selected metadata; page objects remain in the MongoDB stub. They are not automatically written to Drive.
- **Implementation risk:** None if MongoDB remains the source of truth for page objects. A future requirement to recover all page objects from Drive alone would require a separate serialization/round-trip design.
- **Backward compatibility:** No change preserves the current Drive file format and behavior.

### Test file

#### `server/homebrew.api.spec.js`

- **Change required:** Add focused tests for create/update persistence, defaults on load, invalid object rejection, and Google-backed stub retention. Add clone-path coverage if clone inheritance is implemented.
- **Why:** These tests protect the write/read contract and the conditional Google and clone paths.
- **Implementation risk:** Low for production behavior; test fixtures may need to reflect required PageObject fields and defaults.
- **Backward compatibility:** Tests do not affect runtime compatibility. Keep existing API tests valid for requests that omit `pageObjects`.

## Phase One implementation results

- Added the Mongoose `PageObject` subdocument schemas and `HomebrewSchema.pageObjects` with an empty-array default, typed fields, per-object validation, a 500-object cap, unique IDs, and a page-count bound.
- Added `pageObjects: []` to new-brew and legacy-load defaults.
- Added server validation before create/update persistence and before any Google Drive write. Invalid array and schema data is returned as a 400 error.
- Kept page objects in MongoDB for Google-backed brews and included them in the `/new/:id` clone projection.
- Added API tests for create/update propagation, defaulting, and Google-stub retention.
- No editor, rendering, UI, or drag-and-drop files were changed. Local browser draft recovery remains unchanged.

## Verification results

- `npm test -- server/homebrew.api.spec.js` — passed, 62 tests.
- Mongoose schema check — passed for the empty-array default, valid text object, and rejection of out-of-range geometry/page numbers and unsafe image URLs.
- `npx eslint server/homebrew.model.js server/brewDefaults.js server/homebrew.api.js server/page-routes.js server/homebrew.api.spec.js` — exited successfully with 0 errors and 28 warnings (key-spacing, unused-variable, and brace-style warnings).
- `git diff --check` — passed with no whitespace errors.
