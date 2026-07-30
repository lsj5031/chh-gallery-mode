# CHH Gallery Mode

Responsive gallery view + accessible lightbox for [Chiphell](https://www.chiphell.com/) (Discuz X3.5) photo threads.

## Gallery View

<img src="screenshot-gallery.jpg" width="100%" alt="Gallery View">

Masonry-style photo grid with full-resolution images, author names (in Chiphell red), timestamps, and EXIF data. The toolbar at the top provides all controls.

## Lightbox Viewer

<img src="screenshot-lightbox.jpg" width="100%" alt="Lightbox">

Dark immersive lightbox with keyboard navigation, image counter, author info panel, and links to source post / original image.

## Forum View with Toolbar

<img src="screenshot-forum-view.jpg" width="100%" alt="Forum View">

The toolbar sits at the top of the native forum view, providing quick access to all features without leaving the familiar Chiphell layout.

## Features

- **Gallery Grid** — 4-column masonry layout (responsive: 3-col tablet, 2-col mobile) with lazy-loaded full-resolution images
- **Lightbox** — `←` / `→` navigation, image preloading, info panel toggle (`i`), caption + EXIF display
- **Chiphell Theme** — Light UI matching Chiphell's native design: `#a90000` red accents, 微软雅黑 font stack
- **Toolbar Controls** — Forum/Gallery toggle, declutter, OP-only, hide quoted images, external images toggle, auto-load, page jump
- **Smart Filtering** — Excludes avatars, smilies, signatures, quoted images, and site chrome icons; only user-uploaded content images
- **Source Post Modal** — View the original post text with full HTML content
- **Keyboard Shortcuts** — `?` help, `f` forum, `g` gallery, `d` declutter, `o` OP-only, `q` hide quotes, `a` auto-load, `p`/`n` page nav
- **Accessibility** — ARIA labels, focus trapping in dialogs, focus-visible outlines, `prefers-reduced-motion` support
- **Settings Persistence** — View preferences saved to `localStorage`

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

Images are displayed at full resolution with `loading="lazy"` and `decoding="async"`. The lightbox preloads adjacent images for smooth navigation. Multi-page threads support auto-loading the next page's images into the gallery.## Project Structure

```
chh-gallery-mode.user.js    — Main userscript (self-contained, no build step)
screenshot-gallery.jpg       — Gallery view screenshot
screenshot-lightbox.jpg      — Lightbox viewer screenshot
screenshot-forum-view.jpg    — Forum view with toolbar screenshot
LICENSE                      — MIT License
```

## License

MIT
