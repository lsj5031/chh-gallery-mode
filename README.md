# CHH Gallery Mode

Responsive gallery view + accessible lightbox for [Chiphell](https://www.chiphell.com/) (Discuz X3.5) photo threads.

## Gallery View

<img src="screenshot-gallery.jpg" width="100%" alt="Gallery View">

Masonry-style photo grid with full-resolution images, author names (in Chiphell red), timestamps, and EXIF data. The toolbar at the top provides all controls.

## Lightbox Viewer

<img src="screenshot-lightbox.jpg" width="100%" alt="Lightbox">

Dark immersive lightbox with keyboard navigation, image counter, and links to source post / original image. The info panel (author, EXIF, caption) is hidden by default to maximize image space — press `i` to toggle it.

## Forum View with Toolbar

<img src="screenshot-forum-view.jpg" width="100%" alt="Forum View">

The toolbar sits at the top of the native forum view, providing quick access to all features without leaving the familiar Chiphell layout.

## Features

- **Gallery Grid** — 4-column masonry layout (responsive: 3-col tablet, 2-col mobile) with lazy-loaded full-resolution images
- **Lightbox** — `←` / `→` navigation, image preloading, info panel hidden by default (toggle with `i`), caption + EXIF display
- **Dynamic Image Support** — MutationObserver detects images loaded dynamically by Chiphell's JavaScript (only ~10 placeholder `<img>` tags in the raw HTML; JS inserts the rest from `static.chiphell.com` CDN)
- **Chiphell Theme** — Light UI matching Chiphell's native design: `#a90000` red accents, 微软雅黑 font stack
- **Toolbar Controls** — Forum/Gallery toggle, declutter, OP-only, hide quoted images, external images toggle, auto-load, page jump
- **Smart Filtering** — Excludes avatars, smilies, signatures, quoted images (toggleable), and site chrome icons; only user-uploaded content images
- **Source Post Modal** — View the original post text with full HTML content
- **Keyboard Shortcuts** — `?` help, `f` forum, `g` gallery, `d` declutter, `o` OP-only, `q` hide quotes, `a` auto-load, `p`/`n` page nav, `l` load next page
- **Help Modal** — Keyboard shortcut reference with scroll lock, Escape to close
- **Accessibility** — ARIA labels, focus trapping in dialogs, focus-visible outlines, `prefers-reduced-motion` support
- **Settings Persistence** — View preferences saved to `localStorage`

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `?` | Show keyboard shortcuts |
| `f` | Switch to forum view |
| `g` | Switch to gallery view |
| `d` | Toggle declutter (hide signatures, etc.) |
| `o` | Toggle OP-only (show only first post's images) |
| `q` | Toggle hide quoted images |
| `a` | Toggle auto-load next page |
| `p` / `n` | Previous / next page |
| `l` | Load next page into gallery |
| `i` | Toggle info panel in lightbox |
| `←` / `→` | Previous / next image in lightbox |
| `Esc` | Close lightbox / modal / help |

Shortcuts only work when no dialog is open and focus is not in an input field.

## Installation

1. Install a userscript manager ([Tampermonkey](https://www.tampermonkey.net/) / [Violentmonkey](https://violentmonkey.github.io/))
2. Open `chh-gallery-mode.user.js` and click "Install" (or copy-paste the contents into a new userscript)
3. Navigate to any Chiphell photo thread — the gallery toolbar appears automatically at the top

## Supported URLs

```
*://*.chiphell.com/forum.php?mod=viewthread&tid=*
*://*.chiphell.com/thread-*.html
*://*.chiphell.com/article-*.html
```

## How It Works

The script parses Discuz X3.5's DOM to extract attachment images from each post, filtering by:
- `img#aimg_*` elements with `file=` attribute (native Discuz attachments)
- `static.chiphell.com/forum/` CDN URLs (Chiphell's attachment CDN)
- External images (opt-in via toolbar toggle)

**Dynamic loading:** Chiphell serves only ~10 placeholder `<img>` tags in the server-rendered HTML (with `src="static/image/common/none.gif"`). JavaScript dynamically inserts the remaining 120+ images and replaces `src` with real CDN URLs. A MutationObserver watches for these DOM changes and re-parses the page with a 500ms debounce.

Images are displayed at full resolution with `loading="lazy"` and `decoding="async"`. The lightbox preloads adjacent images for smooth navigation. Multi-page threads support auto-loading the next page's images into the gallery.

## Project Structure

```
chh-gallery-mode.user.js    — Main userscript (self-contained, no build step)
screenshot-gallery.jpg       — Gallery view screenshot
screenshot-lightbox.jpg      — Lightbox viewer screenshot
screenshot-forum-view.jpg    — Forum view with toolbar screenshot
LICENSE                      — MIT License
```

## License

MIT
