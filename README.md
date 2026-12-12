# dhr.vn

The fast, accessible base layer of dhr.vn: a calm reader layout for the home page,
posts and pages. The 3D workshop ("world mode") loads on top of this on capable
devices; nothing here depends on it.

The existing site in `../DHR.vn` is untouched. Content was copied from it once.

## Run

```bash
npm run dev      # build + serve http://127.0.0.1:4321, rebuilds on change
npm run build    # writes dist/ (deploy this folder)
```

No dependencies. Node 20+.

## Layout

| Path | What |
|------|------|
| `content/posts/*.html` | Blog posts. HTML fragment with a JSON comment on top (`title`, `date`, `description`, optional `cover`, `excerpt`, `draft`). File name = slug. |
| `content/pages/*.html` | Regular pages (`about`, `contact`). Same format; `nav` = which nav item to highlight; |
| `build.mjs` | Templates + build + dev server. |
| `src/css/base.css` | Tokens (night / paper themes), footer. |
| `src/css/reader.css` | Top bar, posts, pages, contact form, and the contents rows on Writing. |
| `src/js/peek.js` | Hovering a contents row shows what's behind it in the left margin (wide screens with a mouse). |
| `src/js/prompt.js` | The old header command line. No longer loaded since the move away from the terminal look. |
| `src/js/theme.js` | Light / dark override switch in the footer (default: follow the browser). |
| `public/` | Copied to `dist/` as-is (images, `_headers`). |

## New post

Create `content/posts/my-post.html`:

```html
<!--
{
  "title": "My post",
  "date": "2026-11-01",
  "description": "One line for search results.",
  "cover": "/images/blog/whatever.jpg",
  "excerpt": "Shown on the blog index."
}
-->
<p>Body HTML…</p>
```

Footnotes use the same markup as the old site (`<sup><a href="#fn1" id="ref1">1</a></sup>` + `<div class="footnotes">`).

## World mode (`src/js/uplink.js`, `world.js`, `warehouse.js`, `seat.js`, `arm.js`)

Every page has a place in a 3D workshop, seen from your spot behind its desk: the desk monitor
is your browser (home, blog, about, posts), the phone shows contact, the books hand off to
the `/reading/` app. The TV wall (blog), the evidence board (about) and the rest are things
you click to open their page in place.

- **`uplink.js`** (every page): loads `world.js` in the background on capable devices
  (WebGL2, no Save-Data, `deviceMemory` >= 4 when reported) and wires every `[data-jack]`
  control (the footer's "Step into the workshop").
- **Jack out:** the page's live `<main>` moves onto the monitor
  (`CSS3DRenderer`, sized to the window) and the camera starts where it fills the window; the
  robot arm (`arm.js`) yanks the plug out of your neck and you get up from the desk.
- **In the world** you stand and look around (`seat.js`: drag, or the arrow keys); the
  monitor runs a screensaver (JACK IN TO ENTER). Going into the screen is always jacking in:
  clicking the monitor, or a thing that opens a page, sits you down, the arm plugs you in and
  you dive into the page (the origin page with no reload, any other loads for real). The
  phone comes up into view where you're looking, with the contact page. Esc puts the phone down, or jacks
  you back into the page you started on.
- **`warehouse.js`** loads the room (GLB from `src/models/`, built by `blender/`, see
  VISION.md) and owns the live props: monitor (`shapeMonitor`), link (arm, plug, cable,
  sparks), the phone, what the screens and TVs show (the car's time circuits too), the hazy
  view out of the window, neon flicker, the sunbeam, and the dust and grime (a shader on the
  lit materials, so nothing extra to download).
- three.js `0.170.0` from jsDelivr via an import map (KTX2 transcoder and Meshopt decoder come
  from the same place).

## Rules of thumb

- The text is never themed: Lora, ~68ch, no effects on body copy. Mono is only for code;
  the CRT faces stay in the workshop, the About case file and the footer band.
- The home page is the intro and its footnotes, with my latest reads swept into a low heap
  along the foot of the page (as many as fit; newest on top; laid out the same way every
  visit) and a broom leaning on the right. Pick the broom up and the whole page can be swept,
  books and words; put it down and everything goes home. Clicking a book shows my review.
  The list is `home-pile.json`, built from `public/reading/data.js` on every build;
  everything else is `src/js/favourites.js`. With JS off it's just the text.
- `/reading/` is a CSS bookcase (no three.js); its import map is only there for world mode.
- Adding a book to `/reading/`: drop its cover in `public/reading/covers/<isbn>.jpg`, then run
  `npm run thumbs` to make its small shelf cover (until then the shelf uses the full one).
