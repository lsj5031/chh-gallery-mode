# CHH Gallery Mode

Responsive gallery view + accessible lightbox for [Chiphell](https://www.chiphell.com/) (Discuz X3.5) photo threads.

## What it does

CHH Gallery Mode turns the images on the **current Chiphell thread page** into a focused, responsive gallery. It keeps the native forum available, adds an accessible lightbox, and filters out common forum noise such as avatars, smilies, signatures, quoted images, and site icons.

Gallery mode intentionally stays on the current thread page. It does not automatically load another page, and it does not expose page navigation while gallery mode is active. Switch back to **论坛 / Forum** view when you need Chiphell's normal pagination controls or the script's manual page navigation.

## Quick start

1. Install a userscript manager:
   - [Tampermonkey](https://www.tampermonkey.net/) for Chrome, Edge, Firefox, or Safari
   - [Violentmonkey](https://violentmonkey.github.io/) for Chrome, Firefox, or Chromium-based browsers
2. Open the direct [Raw userscript file](https://raw.githubusercontent.com/lsj5031/chh-gallery-mode/main/chh-gallery-mode.user.js).
3. Install it through your userscript manager when prompted.
   - If the manager does not offer an install prompt, create a new script, copy the Raw file contents, paste them into the editor, and save it.
4. Open or refresh a supported Chiphell thread.
5. Click **画廊 / Gallery** in the toolbar to switch from the native forum to the gallery view.

The script uses `@grant none` and does not require a separate server, build step, API key, or account beyond the normal Chiphell page access.

## Using the gallery

### Gallery view

- **画廊 / Gallery** — show the current page's discovered images in a responsive masonry grid with source and original-image links. Open an image to access its details.
- **论坛 / Forum** — return to the native Chiphell thread view.
- **隐藏元素 / Declutter** — hide signatures and selected forum chrome.
- **外部图 / External images** — include or exclude hot-linked images that are not native Chiphell attachments.
- **只看楼主 / OP only** — follow Chiphell's native `authorid` filter for the original poster; click it again to return to the unfiltered thread.
- **隐藏引用 / Hide quotes** — exclude images inside quoted posts.

Gallery mode is deliberately limited to the current page. There is no auto-load, infinite scroll, next-page button, page-jump control, or gallery `p`/`n` page navigation.

### Image cards and lightbox

- Click any image card to open the lightbox.
- Use `←` / `→` to move between images on the current page.
- Scroll the mouse wheel **down / up** in the lightbox to move to the next / previous image; a long caption or EXIF panel under the cursor still scrolls natively.
- Press `i` or click the info button to show author, timestamp, caption, EXIF, source-post, and original-image details.
- Click **源文本阅读 / Source post** to inspect the sanitized post content.
- Click **原图 / Original** to open the full image in a new tab.
- Press `Esc` to close the lightbox or another open dialog.

### Forum view navigation

When you need another thread page, click **论坛 / Forum** first. In forum view, the toolbar can expose:

- **上一页 / Previous page** and **下一页 / Next page** links
- The page-number jump field
- `p` for the previous page and `n` for the next page

These controls are intentionally unavailable in gallery view so browsing a gallery cannot unexpectedly leave the current page.

## Screenshots

### Gallery View

<img src="screenshot-gallery.jpg" width="100%" alt="Gallery View">

Masonry-style photo grid with full-resolution images and source/original-image links. Image details are available in the lightbox.

### Lightbox Viewer

<img src="screenshot-lightbox.jpg" width="100%" alt="Lightbox">

Dark immersive lightbox with keyboard navigation, image counter, and links to the source post and original image. The info panel is hidden by default to maximize image space — press `i` to toggle it.

### Forum View with Toolbar

<img src="screenshot-forum-view.jpg" width="100%" alt="Forum View">

The toolbar sits above the native forum view, providing quick access to the gallery and filtering features without leaving the familiar Chiphell layout.

## Features

- **Gallery Grid** — 3-column masonry layout on desktop and tablet (responsive: 1-col mobile) with lazy-loaded full-resolution images
- **Lightbox** — `←` / `→` / mouse-wheel navigation, image preloading, info panel hidden by default (toggle with `i`), caption + EXIF display
- **Dynamic Image Support** — MutationObserver detects images loaded dynamically by Chiphell's JavaScript (only ~10 placeholder `<img>` tags in the raw HTML; JS inserts the rest from `static.chiphell.com` CDN)
- **Chiphell Theme** — Light UI matching Chiphell's native design: `#a90000` red accents, 微软雅黑 font stack
- **Toolbar Controls** — Forum/Gallery toggle, declutter, OP-only, quoted-image filtering, and external-image filtering
- **Smart Filtering** — Excludes avatars, smilies, signatures, quoted images (toggleable), and site chrome icons; only user-uploaded content images
- **Source Post Modal** — View the original post text with sanitized HTML content
- **Keyboard Shortcuts** — `?` help, `f` forum, `g` gallery, `d` declutter, `o` OP-only, `q` hide quotes, `p`/`n` forum-view page navigation
- **Help Modal** — Keyboard shortcut reference with scroll lock and Escape to close
- **Accessibility** — ARIA labels, focus trapping in dialogs, focus-visible outlines, and `prefers-reduced-motion` support
- **Settings Persistence** — View and filtering preferences saved to `localStorage`

## Keyboard shortcuts

Shortcuts only work when no dialog is open and focus is not in an input field.

| Key | Action |
|-----|--------|
| `?` | Show keyboard shortcuts |
| `f` | Switch to forum view |
| `g` | Switch to gallery view |
| `d` | Toggle declutter (hide signatures, etc.) |
| `o` | Toggle OP-only (show only the original poster's images) |
| `q` | Toggle hiding quoted images |
| `p` | Go to the previous page in forum view |
| `n` | Go to the next page in forum view |
| `i` | Toggle the lightbox info panel |
| `←` / `→` | Previous / next image in the current gallery |
| `Esc` | Close the lightbox, source-post modal, or help dialog |

## Supported URLs

```text
*://*.chiphell.com/forum.php?mod=viewthread&tid=*
*://*.chiphell.com/thread-*.html
*://*.chiphell.com/article-*.html
```

The script only runs on Chiphell hosts and is loaded at `document-idle` so the forum's initial markup is available before parsing begins.

## Troubleshooting

### The gallery says no images were found

1. Confirm the page is a supported Chiphell thread URL.
2. Wait briefly for the page's attachment JavaScript to finish; the userscript watches for those images and reparses the gallery automatically. Refresh only as a fallback if the native forum itself never finishes loading the attachments.
3. Check the native **论坛 / Forum** view to confirm the images are visible there.
4. If the images are hot-linked rather than Chiphell attachments, **外部图 / External images** is enabled by default; if needed, click it to ensure the filter is on.
5. If an image is inside a quote, disable **隐藏引用 / Hide quotes** if you want quoted images included.

### The gallery count is lower than expected

The count excludes avatars, smilies, icons, signatures, quoted images, and other filtered content by design. The count also represents the current thread page only; gallery mode never combines images from later pages.

### The toolbar or gallery does not appear

- Check that the userscript manager has the script enabled.
- Refresh after installing or updating the script.
- Check the manager's console/error panel for a script parse error.
- Verify that the URL matches one of the supported patterns above.

## How it works

The script parses Discuz X3.5's DOM to extract attachment images from each post, filtering by:

- `img#aimg_*` elements with a `file=` attribute (native Discuz attachments)
- `static.chiphell.com/forum/` CDN URLs (Chiphell's attachment CDN)
- External images when enabled through the toolbar

Chiphell may initially serve only a small number of placeholder `<img>` tags with `src="static/image/common/none.gif"`. Its own JavaScript then inserts or updates the remaining attachment images. A MutationObserver watches for those DOM changes and reparses the current document with a short debounce, so a normal page refresh is not required after the attachments appear.

Images are displayed at full resolution with `loading="lazy"` and `decoding="async"`. The lightbox preloads adjacent images for smooth navigation within the current page. No background fetch or automatic page loading is performed.

## Development

This is a self-contained userscript; there is no build step.

```bash
npm install
npm run lint
npm run format:check
```

To format the script after editing:

```bash
npm run format
```

## Project structure

```text
chh-gallery-mode.user.js    — Main userscript (self-contained, no build step)
screenshot-gallery.jpg      — Gallery view screenshot
screenshot-lightbox.jpg     — Lightbox viewer screenshot
screenshot-forum-view.jpg   — Forum view with toolbar screenshot
LICENSE                     — MIT License
```

## License

MIT
