# PageObject Subdocument Design

## Coordinate and page model

Store objects in page-local coordinates relative to the page's trim area. `x`, `y`, `width`, and `height` are normalized fractions from `0` to `1`, independent of screen zoom or rendered pixel size. Use 1-based page numbers, corresponding to pages such as `p1` in the renderer.

## Fields, defaults, and validation

| Field | Default | Validation |
|---|---|---|
| `id` | Generated opaque ID | Required; unique within the brew |
| `type` | — | Required; `text`, `image`, or `shape` |
| `page` | — | Required positive integer |
| `x`, `y` | `0` | Numbers in `[0, 1]` |
| `width`, `height` | — | Required numbers in `[0, 1]`; object bounds must fit on the page |
| `rotation` | `0` | Number in `[-360, 360]` |
| `zIndex` | `0` | Integer in `[0, 1000]` |
| `visible`, `locked` | `true`, `false` | Booleans |
| `textBox` | — | Present only when `type` is `text` |
| `image` | — | Present only when `type` is `image` |
| `shape` | — | Present only when `type` is `shape` |

Type-specific fields:

- **Text box:** `content` (default `""`, bounded length), `fontFamily`, `fontSize`, `fontWeight`, `fontStyle`, `color`, `align`, `verticalAlign`, and `padding`. Restrict alignment and style fields to enums; validate colors rather than accepting arbitrary CSS.
- **Image:** `src` (required, bounded length), `alt` (default `""`), and `fit` (`contain`, `cover`, or `fill`). Validate source policy at the API boundary: allow only approved URL schemes or managed asset paths, and reject data URLs.
- **Shape:** `kind` (`rect`, `ellipse`, or `line`), `fill` (default `transparent`), `stroke` (default `#000000`), and `strokeWidth` (default `1`, bounded non-negative number).

Validate that the payload matches `type`, for example rejecting `image` data on a text object. Also impose an object-count limit and per-field length limits. The example uses 500 objects and 20,000 text characters as initial limits; tune them to product needs.

## Mongoose schema example

In `server/homebrew.model.js`, define the subdocument schemas before `HomebrewSchema`:

```js
const TextBoxSchema = new mongoose.Schema({
	content       : { type: String, default: '', maxlength: 20000 },
	fontFamily    : { type: String, default: 'sans-serif', maxlength: 128 },
	fontSize      : { type: Number, default: 12, min: 1, max: 200 },
	fontWeight    : { type: String, enum: ['normal', 'bold'], default: 'normal' },
	fontStyle     : { type: String, enum: ['normal', 'italic'], default: 'normal' },
	color         : { type: String, default: '#000000', match: /^#[0-9a-fA-F]{6}$/ },
	align         : { type: String, enum: ['left', 'center', 'right', 'justify'], default: 'left' },
	verticalAlign : { type: String, enum: ['top', 'middle', 'bottom'], default: 'top' },
	padding       : { type: Number, default: 0, min: 0, max: 100 }
}, { _id: false, strict: 'throw' });

const ImageObjectSchema = new mongoose.Schema({
	src : { type: String, required: true, maxlength: 2048 },
	alt : { type: String, default: '', maxlength: 500 },
	fit : { type: String, enum: ['contain', 'cover', 'fill'], default: 'contain' }
}, { _id: false, strict: 'throw' });

const ShapeObjectSchema = new mongoose.Schema({
	kind        : { type: String, enum: ['rect', 'ellipse', 'line'], required: true },
	fill        : {
		type      : String,
		default   : 'transparent',
		validate  : {
			validator : (value)=>value === 'transparent' || /^#[0-9a-fA-F]{6}$/.test(value),
			message   : 'Fill must be transparent or a six-digit hex color'
		}
	},
	stroke      : { type: String, default: '#000000', match: /^#[0-9a-fA-F]{6}$/ },
	strokeWidth : { type: Number, default: 1, min: 0, max: 72 }
}, { _id: false, strict: 'throw' });

const PageObjectSchema = new mongoose.Schema({
	id       : { type: String, required: true, default: () => nanoid(12), maxlength: 64 },
	type     : { type: String, enum: ['text', 'image', 'shape'], required: true },
	page     : { type: Number, required: true, min: 1, validate: Number.isInteger },
	x        : { type: Number, required: true, default: 0, min: 0, max: 1 },
	y        : { type: Number, required: true, default: 0, min: 0, max: 1 },
	width    : { type: Number, required: true, min: 0, max: 1 },
	height   : { type: Number, required: true, min: 0, max: 1 },
	rotation : { type: Number, default: 0, min: -360, max: 360 },
	zIndex   : { type: Number, default: 0, min: 0, max: 1000, validate: Number.isInteger },
	visible  : { type: Boolean, default: true },
	locked   : { type: Boolean, default: false },

	textBox : { type: TextBoxSchema },
	image   : { type: ImageObjectSchema },
	shape   : { type: ShapeObjectSchema }
}, { _id: false, strict: 'throw' });

PageObjectSchema.pre('validate', function() {
	const payloads = {
		text  : this.textBox,
		image : this.image,
		shape : this.shape
	};
	const matchingPayload = payloads[this.type];

	if(!matchingPayload) {
		if(this.type === 'text' || this.type === 'image' || this.type === 'shape') {
			this.invalidate(this.type === 'text' ? 'textBox' : this.type, `Payload required for ${this.type} objects`);
		}
		return;
	}

	for(const [type, payload] of Object.entries(payloads)) {
		if(type !== this.type && payload != null) {
			this.invalidate(type, `Payload is not valid for ${this.type} objects`);
		}
	}

	const isLine = this.type === 'shape' && this.shape?.kind === 'line';
	if((!isLine && (this.width <= 0 || this.height <= 0)) ||
		(isLine && this.width <= 0 && this.height <= 0)) {
		this.invalidate('width', 'Object dimensions must be positive');
	}

	if(this.x + this.width > 1 || this.y + this.height > 1) {
		this.invalidate('width', 'Object bounds must fit within the page');
	}
});
```

Add the array to the existing `HomebrewSchema` definition:

```js
pageObjects : {
	type    : [PageObjectSchema],
	default : [],
	validate : [
		{
			validator : (objects)=>objects.length <= 500,
			message   : 'A brew may contain at most 500 page objects'
		},
		{
			validator : (objects)=>new Set(objects.map((object)=>object.id)).size === objects.length,
			message   : 'Page object IDs must be unique within a brew'
		}
	]
}
```

This is an additive field; retain all existing fields and schema options in `HomebrewSchema`. `PageObjectSchema` uses `_id: false` because it defines its own stable `id`.

If `pageCount` is reliably maintained, add an array validator that rejects objects whose `page` exceeds it. Otherwise, validate positive page numbers and enforce available-page limits when rendering. Keep API-boundary validation in addition to Mongoose validation, particularly for image source policy and validating request data before merging it into the saved brew.

## Related integration

Add `pageObjects: []` to the new-brew and legacy-load defaults in `server/brewDefaults.js`. Keep the structured objects on the MongoDB document/stub for Google Drive-backed brews; the Drive text content does not automatically serialize this field.
