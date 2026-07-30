# CHH Gallery Mode

Responsive gallery view + accessible lightbox for [Chiphell](https://www.chiphell.com/) (Discuz X3.5) photo threads.

![Gallery Mode Screenshot](screenshot-gallery.png)

## Features

- **Gallery Grid** — Masonry-style photo grid with full-resolution images, author names, timestamps, and EXIF data
- **Lightbox Viewer** — Dark immersive lightbox with keyboard navigation (← →), info panel, and image counter
- **Chiphell-Matching Theme** — Light UI that blends naturally with Chiphell's native forum design (`#a90000` red accents, 微软雅黑 font stack)
- **Toolbar Controls** — Forum/Gallery toggle, declutter, OP-only filter, hide quoted images, external image toggle, auto-load next page
- **Pagination** — Page jump input, previous/next page navigation, load-more support
- **Smart Filtering** — Excludes avatars, smilies, signatures, quoted images, and site chrome icons
- **Source Post Modal** — View the original post text with full HTML content
- **Keyboard Shortcuts** — `?` help, `f` forum view, `g` gallery, `d` declutter, `o` OP-only, `q` hide quotes, and more
- **Responsive** — 4-column desktop → 3-column tablet → 2-column mobile
- **Accessibility** — ARIA labels, focus management, focus-visible outlines, reduced-motion support

## Installation

1. Install a userscript manager ([Tampermonkey](https://www.tampermonkey.net/) / [Violentmonkey](https://violentmonkey.github.io/))
2. Open `chh-gallery-mode.user.js` and click "Install" (or copy-paste the contents)
3. Navigate to any Chiphell thread — the gallery toolbar appears at the top

## Supported URLs

```
*://*.chiphell.com/forum.php?mod=viewthread&tid=*
*://*.chiphell.com/thread-*.html
*://*.chiphell.com/article-*.html
```

## How It Works

The script parses Discuz X3.5's DOM to extract attachment images from each post, filtering by:
- `img#aimg_*` elements with `file=` attribute (native Discuz attachments)
- `static.chiphell.com/forum/` CDN URLs
- External images (opt-in via toolbar toggle)

Images are displayed at full resolution with lazy loading. The lightbox preloads adjacent images for smooth navigation.

## Project Structure

```
chh-gallery-mode.user.js   — Main userscript (self-contained, no build step)
demo/
  index.html                — Local preview page with sample data
screenshot-gallery.png      — Gallery mode screenshot
```

## License

MIT
