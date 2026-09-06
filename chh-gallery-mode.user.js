// ==UserScript==
// @name         CHH Gallery Mode
// @namespace    https://github.com/lsj5031/chh-gallery-mode
// @version      0.2.0
// @description  Responsive gallery + accessible lightbox for Chiphell (Discuz X3.5) photo threads. Only shows user-uploaded attachments (or opted-in external images); excludes avatars, smilies, quoted images, and signatures. Keyboard shortcuts, help modal, declutter, and OP-only filter.
// @author       lsj5031
// @match        *://*.chiphell.com/forum.php?mod=viewthread&tid=*
// @match        *://*.chiphell.com/thread-*.html
// @match        *://*.chiphell.com/article-*.html
// @run-at       document-idle
// @grant        none
// @license      MIT
// ==/UserScript==
/*
 * =============================================================================
 * CONFIRMED DOM CONTRACT — Chiphell (Discuz X3.5)
 * -----------------------------------------------------------------------------
 * Inspected threads:
 *   - https://www.chiphell.com/forum.php?mod=viewthread&tid=2852600
 *   - https://www.chiphell.com/thread-2853764-1-1.html
 * Layout: Discuz! X3.5 classic table-based viewthread, UTF-8, Chinese.
 *
 * POST CONTAINER (stable key):
 *   <div id="post_2734466"> ... <table cellspacing="0" cellpadding="0"> ... </table> </div>
 *   - `id` always matches /^post_\d+$/
 *   - the post id `2734466` is the same as `pid=` in the permalink
 *
 * AUTHOR:
 *   <div class="authi"> <a href="home.php?mod=space&uid=12345" class="xw1">shiori_2003</a> </div>
 *   (also as a poster-only attribute; TS captures the first non-empty link text)
 *   - Online/offline status sits inside the same .authi block as a span/text.
 *
 * TIMESTAMP:
 *   <em id="authorposton_2734466">发表于 2026-7-28 20:36</em>
 *   Format: "发表于 YYYY-M-D H:M" (sometimes "发表于 M-D H:M" within the same year).
 *
 * MESSAGE BODY:
 *   <td class="t_msg" id="postmessage_2734466">
 *     ... [attach] tags rendered as:
 *     <ignore_js_op>
 *       <img id="aimg_987654" aid="987654"
 *            src="static/image/common/none.gif"       ← PLACEHOLDER in raw HTML!
 *            zoomfile="https://static.chiphell.com/forum/202607/28/abc123.jpg"
 *            file="https://static.chiphell.com/forum/202607/28/abc123.jpg"
 *            class="zoom" width="980" inpost="1" />
 *       <div class="tip tip_4 aimg_tip" ...></div>   ← per-image tooltip div
 *     </ignore_js_op>
 *     ...
 *     <div class="quote"><blockquote>quoted text</blockquote></div>  ← skip
 *   </td>
 *
 * DYNAMIC IMAGE LOADING (critical — 2026-07-30 update):
 *   Chiphell now serves attachment images from static.chiphell.com CDN.
 *   The server-rendered HTML contains only ~10 <img> tags with placeholder
 *   src="static/image/common/none.gif". JavaScript dynamically:
 *     1. Inserts additional <img> tags into <ignore_js_op> containers
 *     2. Replaces src with the real CDN URL from the file= attribute
 *   The raw HTML has ~10 <img> tags but 134+ after JS completes.
 *   A MutationObserver re-parses the page when new images appear.
 *
 * CONTENT IMAGES (what we want):
 *   1. Attachment images: <img id="aimg_*" file="https://static.chiphell.com/forum/...">
 *      - `file` carries the full-size CDN URL (preferred, always present).
 *      - `zoomfile` also carries the full-size CDN URL.
 *      - `src` is a PLACEHOLDER (none.gif) in raw HTML; JS replaces it.
 *      - After JS runs, `src` == `file` == `zoomfile` (no separate thumbnail).
 *      - No enclosing <a> tag (images sit directly inside <ignore_js_op>).
 *   2. Hot-linked (external) images: <img src="https://i.imgur.com/...">
 *
 * EXCLUDE:
 *   - Avatars: data/attachment/avatar/..., uc_server/data/avatar/...
 *   - Smilies: /static/image/smiley/...
 *   - Site chrome icons: /static/image/common/..., /template/.../
 *   - Signature blocks: <div class="sign"> or <div class="signature">
 *   - Quoted blocks: <div class="quote"><blockquote>...</blockquote></div>
 *   - Tiny GIFs / icons (declared width×height ≤ 32)
 *
 * PAGINATION:
 *   <div class="pg">
 *     <a href="forum.php?mod=viewthread&tid=2852600&extra=page%3D1&page=1">‹‹</a>
 *     <strong>1</strong>            ← current
 *     <a href="...&page=2">2</a>
 *     <a href="...&page=3">3</a>
 *     ...
 *     <a href="...&page=12">12</a>
 *     <a href="...&page=2">››</a>
 *   </div>
 *   Total page count: <span class="pg_count"><em>X</em> / Y 页</span>
 *   Next-page URL: the link whose text is "下一页" or whose page# is current+1.
 *   (The "next" link may NOT include page=N — sometimes it is just "?page=2")
 *
 * THREAD URL PATTERNS:
 *   - https://www.chiphell.com/forum.php?mod=viewthread&tid=2852600&page=1
 *   - https://www.chiphell.com/thread-2852600-1-1.html   (rewrite mode)
 * =============================================================================
 */
(function () {
  "use strict";
  // ---------------------------------------------------------------------------
  // 0. Demo-mode hook so the script can be exercised on a local preview page.
  // ---------------------------------------------------------------------------
  const hostIsChh = /(?:^|\.)chiphell\.com$/i.test(location.hostname);
  if (!hostIsChh) return;

  // ---------------------------------------------------------------------------
  // 1. Constants
  // ---------------------------------------------------------------------------
  const NS = "chhg"; // namespace prefix for all generated ids/classes/props
  const LOG_PREFIX = "[CHH Gallery]";
  const STORAGE_KEY = "chhg.settings.v2";
  const UFILES_MARKER = "/data/attachment/forum/";
  const AVATAR_MARKER = "/data/attachment/avatar/";
  const UCDATA_MARKER = "/uc_server/data/avatar/";
  const SMILEY_MARKER = "/static/image/smiley/";
  const COMMON_ICON_MARKER = "/static/image/common/";
  const TEMPLATE_MARKER = "/template/";
  const ATTACH_HREF_TOKEN = "mod=attachment";
  const DEBUG = false;
  const WHEEL_NAV_COOLDOWN_MS = 250; // ms between wheel-triggered lightbox navigations
  const PATHNAME_REWRITE_RE = /^\/thread-(\d+)(?:-\d+-\d+)?\.html$/;
  const PATHNAME_LEGACY_RE = /^\/forum\.php$/;
  const QUERY_REWRITE_RE = /(^|[?;&])mod=viewthread(&|$)/;
  const QUERY_TID_RE = /(^|[?;&])tid=(\d+)/;
  const QUERY_PAGE_RE = /(^|[?;&])page=(\d+)/;

  // ---------------------------------------------------------------------------
  // 2. Diagnostics
  // ---------------------------------------------------------------------------
  function warn() {
    try {
      const args = Array.prototype.slice.call(arguments);
      args.unshift(LOG_PREFIX);
      console.warn.apply(console, args);
    } catch (e) {
      /* ignore */
    }
  }
  function info() {
    if (!DEBUG) return;
    try {
      const args = Array.prototype.slice.call(arguments);
      args.unshift(LOG_PREFIX);
      console.info.apply(console, args);
    } catch (e) {
      /* ignore */
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Settings (versioned localStorage, fail-open)
  // ---------------------------------------------------------------------------
  const DEFAULT_SETTINGS = {
    view: "forum", // "forum" | "gallery"
    declutter: true,
    includeExternalImages: true,
    opOnly: false,
    hideQuotedImages: true,
  };
  function loadSettings() {
    const settings = Object.assign({}, DEFAULT_SETTINGS);
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return settings;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        Object.keys(DEFAULT_SETTINGS).forEach(function (key) {
          if (Object.prototype.hasOwnProperty.call(parsed, key)) {
            const v = parsed[key];
            if (typeof v === typeof DEFAULT_SETTINGS[key]) settings[key] = v;
          }
        });
      }
    } catch (e) {
      warn("Malformed settings; using defaults.", e);
    }
    return settings;
  }
  function saveSettings(s) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch (e) {
      warn("Failed to persist settings.", e);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. URL & text helpers
  // ---------------------------------------------------------------------------
  function resolveUrl(value, base) {
    if (!value) return null;
    try {
      const u = new URL(value, base || location.href);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      return u.href;
    } catch (e) {
      return null;
    }
  }
  function normalizeWhitespace(text) {
    return (text || "").replace(/\s+/g, " ").trim();
  }
  function toAbsolutePathname(url) {
    try {
      return new URL(url, location.href).pathname;
    } catch (e) {
      return "";
    }
  }
  function isContentImageUrl(url) {
    if (!url) return false;
    try {
      const parsed = new URL(url, location.href);
      const path = parsed.pathname;
      if (path.indexOf("..") !== -1 || path.indexOf("//") !== -1) return false;
      // Native attachment (same origin or data/attachment/forum/.../cdn host).
      if (path.indexOf(UFILES_MARKER) === 0) return true;
      // Chiphell CDN: static.chiphell.com/forum/... serves full-size attachments.
      if (parsed.hostname === "static.chiphell.com" && path.indexOf("/forum/") === 0) return true;
      // Chiphell CDN mirror under the same path is treated identically.
      return parsed.pathname === "/data/attachment/forum/" || parsed.pathname === "/forum.php";
    } catch (e) {
      return false;
    }
  }
  function isChromeImageUrl(url) {
    if (!url) return false;
    const path = toAbsolutePathname(url);
    return (
      path.indexOf(AVATAR_MARKER) === 0 ||
      path.indexOf(UCDATA_MARKER) === 0 ||
      path.indexOf(SMILEY_MARKER) === 0 ||
      path.indexOf(COMMON_ICON_MARKER) === 0 ||
      path.indexOf(TEMPLATE_MARKER) === 0
    );
  }
  function isForumAttachmentLink(url) {
    if (!url) return false;
    return url.indexOf(ATTACH_HREF_TOKEN) !== -1;
  }
  function threadIdFromUrl(url, base) {
    let u;
    try {
      u = new URL(url, base || location.href);
    } catch (e) {
      return null;
    }
    const m1 = u.pathname.match(PATHNAME_REWRITE_RE);
    if (m1) return m1[1];
    const m2 = u.search.match(QUERY_TID_RE);
    if (m2) return m2[2];
    return null;
  }
  function postUrlFromId(pageUrl, postId) {
    if (!postId) return pageUrl;
    try {
      const u = new URL(pageUrl, location.href);
      u.hash = "post_" + postId;
      return u.href;
    } catch (e) {
      return pageUrl + "#post_" + postId;
    }
  }
  function authorIdFromUrl(url, base) {
    try {
      const u = new URL(url, base || location.href);
      const authorId = u.searchParams.get("authorid");
      return authorId && /^\d+$/.test(authorId) ? authorId : null;
    } catch (e) {
      return null;
    }
  }
  function removeAuthorIdFromUrl(url, base) {
    try {
      const u = new URL(url, base || location.href);
      u.searchParams.delete("authorid");
      return u.href;
    } catch (e) {
      return url;
    }
  }
  function findAuthorFilterUrl(postEl, pageUrl) {
    if (!postEl) return null;
    const tid = threadIdFromUrl(pageUrl);
    const links = postEl.querySelectorAll("a[href]");
    for (let i = 0; i < links.length; i++) {
      const href = resolveUrl(links[i].getAttribute("href"), pageUrl);
      if (!href || !authorIdFromUrl(href, pageUrl)) continue;
      try {
        const u = new URL(href, pageUrl);
        if (
          u.pathname.match(PATHNAME_LEGACY_RE) &&
          u.searchParams.get("mod") === "viewthread" &&
          u.searchParams.get("tid") === tid
        ) {
          return u.href;
        }
      } catch (e) {
        /* ignore malformed links */
      }
    }
    return null;
  }
  function parseThreadPageUrl(url, tid, base) {
    try {
      const u = new URL(url, base || location.href);
      let match;
      if ((match = u.pathname.match(PATHNAME_REWRITE_RE))) {
        // thread-{tid}-{page}-{ver}.html (Discuz rewrite)
        const page = parseInt(match[2] || "1", 10);
        return {
          url: u.href,
          pageNumber: isNaN(page) ? 1 : page,
          index: 0,
          finalPage: u.pathname,
        };
      }
      if (u.pathname.match(PATHNAME_LEGACY_RE) && u.search.match(QUERY_REWRITE_RE)) {
        const pm = u.search.match(QUERY_PAGE_RE);
        const p = pm ? parseInt(pm[2], 10) : 1;
        // Verify `tid` matches.
        const tc = u.search.match(QUERY_TID_RE);
        if (!tc || tc[2] !== tid) return null;
        return { url: u.href, pageNumber: isNaN(p) ? 1 : p, index: 0, finalPage: u.search };
      }
    } catch (e) {
      /* ignore */
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // 5. EXIF footprint capture (text-only — no binary parsing in v1)
  // ---------------------------------------------------------------------------
  // Many CHH photographers paste tools add EXIF blocks: cameras, lenses,
  // aperture/shutter/ISO/focal. We extract a single line from the post body
  // so the gallery card and lightbox can show it. We strip common prefixes.
  const EXIF_LINE_RE =
    /(?:\b(?:Camera|Lens|Model|焦距|镜头|光圈|快门|ISO|感光度|白平衡|机身|光圈值|快门速度|拍摄日期|Resolution|Date|Expo(?:sure)?)\b[^\n\r]{0,160})/i;
  function extractExif(captionText) {
    if (!captionText) return "";
    const m = captionText.match(EXIF_LINE_RE);
    if (!m) return "";
    const s = m[0].trim();
    if (s.length > 220) return s.slice(0, 219) + "\u2026";
    return s;
  }

  // ---------------------------------------------------------------------------
  // 6. Discuz DOM parser
  // ---------------------------------------------------------------------------
  /**
   * Locate all post containers in the current document. The strategy is
   * strict-by-default: we look only for `div[id^="post_"]` elements which
   * Discuz emits inside the thread table block. Any other shape is ignored
   * (mirrors FredMiranda's "walk from the permalink" stance for FM).
   * In demo mode, a user-supplied root can be passed as `_getRoot()`.
   */
  function findPostContainers(doc) {
    const root = doc.body || doc;
    const postEls = root.querySelectorAll('div[id^="post_"]');
    const seen = new Set();
    const out = [];
    for (let i = 0; i < postEls.length; i++) {
      const el = postEls[i];
      if (seen.has(el)) continue;
      seen.add(el);
      const idMatch = (el.id || "").match(/^post_(\d+)$/);
      if (!idMatch) continue;
      out.push({ postEl: el, postId: idMatch[1] });
    }
    return out;
  }
  function findMessageBody(postEl) {
    const candidates = [
      postEl.querySelector('[id^="postmessage_"]'),
      postEl.querySelector("td.t_msg"),
      postEl.querySelector(".t_fsz"),
      postEl.querySelector("[id^='postmessage_']"),
    ].filter(Boolean);
    // Some Discuz skins put the text in #postmessage_* but render attachment
    // images in sibling nodes inside the surrounding .t_fsz wrapper. Prefer
    // the first candidate that actually contains a native attachment so those
    // images are not mistaken for a post with no pictures.
    for (let i = 0; i < candidates.length; i++) {
      if (candidates[i].querySelector('img[id^="aimg_"]')) return candidates[i];
    }
    return candidates[0] || null;
  }
  function findAuthorName(postEl) {
    const matches = postEl.querySelectorAll(".authi");
    if (matches && matches.length) {
      for (let i = 0; i < matches.length; i++) {
        const a = matches[i].querySelector("a.xw1");
        if (a && normalizeWhitespace(a.textContent)) return a;
      }
    }
    // Discuz rarely falls back, but support legacy "楼主" markup.
    const poster = postEl.querySelector('[class*="poster"] a, .firstpost a.xw1');
    if (poster) return poster;
    return null;
  }
  // Accepts "2026-7-28 20:36" / "2026-7-28  20:36" / "发表于 2026-7-28 20:36"
  const TS_RE = /(\d{4}[-\/]\d{1,2}[-\/]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)/;
  function parseTimestamp(postEl) {
    const em = postEl.querySelector('[id^="authorposton_"]');
    if (em) {
      const m = normalizeWhitespace(em.textContent).match(TS_RE);
      if (m) return m[1].replace(/\//g, "-");
    }
    // Fallback: search post element descendants for any timestamp-looking span.
    const nodes = postEl.querySelectorAll("em, span, td, font");
    for (let i = 0; i < nodes.length; i++) {
      const m2 = normalizeWhitespace(nodes[i].textContent).match(TS_RE);
      if (m2) return m2[1].replace(/\//g, "-");
    }
    return "";
  }
  function sanitizeHtmlString(html) {
    const div = document.createElement("div");
    div.innerHTML = html;
    div.querySelectorAll("script, style, iframe, object, embed, form").forEach(function (el) {
      el.remove();
    });
    div.querySelectorAll("*").forEach(function (el) {
      const attrs = el.attributes;
      for (let i = attrs.length - 1; i >= 0; i--) {
        const name = attrs[i].name;
        const value = attrs[i].value;
        if (/^on/i.test(name)) el.removeAttribute(name);
        else if ((name === "href" || name === "src") && /^\s*javascript:/i.test(value)) {
          el.removeAttribute(name);
        }
      }
    });
    return div.innerHTML;
  }
  function parseContentExtras(messageBody, pageUrl) {
    if (!messageBody) return { captionText: "", htmlContent: "", exifText: "" };
    const clone = messageBody.cloneNode(true);
    // Remove image nodes BEFORE we capture caption text — image attrs are
    // noisy and not informative in a caption.
    clone.querySelectorAll("img").forEach(function (img) {
      img.remove();
    });
    // Remove signature dividers and post-edit footers.
    clone
      .querySelectorAll(
        ".sign, .signature, .posthumans, .pst, .manage, .modact .cl, [class*='sign_']"
      )
      .forEach(function (el) {
        el.remove();
      });
    // Edit reason fields such as "编辑 by shiori_2003" can confuse captions.
    clone.querySelectorAll(".editinfo, .edited, .editreason").forEach(function (el) {
      el.remove();
    });
    const captionSource = clone.textContent;
    const captionText = normalizeWhitespace(captionSource);
    // Quote and signature removal sanitization may have left nothing meaningful.
    const safeContent = document.createElement("div");
    safeContent.innerHTML = sanitizeHtmlString(messageBody.innerHTML);
    safeContent.querySelectorAll("img").forEach(function (img) {
      const currentUrl = resolveUrl(img.getAttribute("src"), pageUrl);
      let fallbackUrl = null;
      ["data-src", "file", "zoomfile"].some(function (attr) {
        const candidate = resolveUrl(img.getAttribute(attr), pageUrl);
        if (candidate) {
          fallbackUrl = candidate;
          return true;
        }
        return false;
      });
      if (fallbackUrl && (!currentUrl || isChromeImageUrl(currentUrl))) {
        img.setAttribute("src", fallbackUrl);
      } else if (currentUrl) {
        img.setAttribute("src", currentUrl);
      }
    });
    const htmlContent = safeContent.innerHTML;
    const exifText = extractExif(captionText);
    return { captionText: captionText, htmlContent: htmlContent, exifText: exifText };
  }
  function resolveImage(img, postId, index, pageUrl, includeExternal, hideQuotedImages) {
    const rawSrc = img.getAttribute("data-src") || img.getAttribute("src") || "";
    const src = resolveUrl(rawSrc, pageUrl);
    if (!src) return null;
    // First line of defense: known chrome URL paths.
    if (isChromeImageUrl(src)) return null;
    const anchor = img.closest("a");
    let fullUrl = src;
    let attachmentHref = null;
    if (anchor) {
      const href = anchor.getAttribute("href") || "";
      if (isForumAttachmentLink(href) || /\.jpe?g|\.png|\.gif|\.webp|\.bmp/i.test(href)) {
        const resolvedHref = resolveUrl(href, pageUrl);
        if (resolvedHref) attachmentHref = resolvedHref;
      }
    }
    if (img.id && img.id.indexOf("aimg_") === 0) {
      // Discuz attach image: prefer the file= attribute as the full-URL.
      const fileAttr = img.getAttribute("file");
      if (fileAttr) {
        const resolvedFile = resolveUrl(fileAttr, pageUrl);
        if (resolvedFile) fullUrl = resolvedFile;
      }
    } else if (isContentImageUrl(src)) {
      fullUrl = src;
    } else if (attachmentHref) {
      fullUrl = attachmentHref;
    }
    const w = parseInt(img.getAttribute("width"), 10);
    const h = parseInt(img.getAttribute("height"), 10);
    if (w && h && w <= 32 && h <= 32) return null;
    // Always exclude signature blocks.
    if (img.closest(".sign, .signature, [class*='post-sign']")) return null;
    // Conditionally exclude quoted images based on the hideQuotedImages setting.
    if (hideQuotedImages && img.closest(".quote, blockquote")) return null;
    const isLocalAttach =
      isContentImageUrl(src) ||
      isContentImageUrl(fullUrl) ||
      !!attachmentHref ||
      (img.id && img.id.indexOf("aimg_") === 0);
    if (!isLocalAttach && !includeExternal) return null;
    const thumb = src;
    // For .thumb.jpg style suffixes (Discuz convention), the thumbnail is src,
    // but if src appears to be the *full* image (no ".thumb." in the path),
    // it would still render acceptably at grid size. Browsers handle this.
    return {
      id: (postId || "post") + ":" + index,
      thumbnailUrl: thumb,
      fullUrl: fullUrl,
      attachmentHref: attachmentHref,
      alt: normalizeWhitespace(img.getAttribute("alt") || img.getAttribute("title") || ""),
      width: isNaN(w) ? null : w,
      height: isNaN(h) ? null : h,
    };
  }
  function parsePost(entry, pageUrl, fallbackIndex, includeExternal, hideQuotedImages) {
    const postEl = entry.postEl;
    const postId = entry.postId;
    const body = findMessageBody(postEl);
    const posterEl = findAuthorName(postEl);
    const authorName = posterEl
      ? normalizeWhitespace(posterEl.textContent) || "Unknown"
      : "Unknown";
    const authorUrl =
      posterEl && posterEl.tagName === "A"
        ? resolveUrl(posterEl.getAttribute("href"), pageUrl)
        : null;
    const tsText = parseTimestamp(postEl);
    const extras = parseContentExtras(body, pageUrl);
    const stableId = postId || pageUrl + "#idx" + fallbackIndex;
    const images = [];
    if (body) {
      const imgs = body.querySelectorAll("img");
      for (let i = 0; i < imgs.length; i++) {
        const ti = resolveImage(imgs[i], postId, i, pageUrl, includeExternal, hideQuotedImages);
        if (ti) images.push(ti);
      }
    }
    return {
      id: stableId,
      postEl: postEl,
      author: authorName,
      authorUrl: authorUrl,
      timestampText: tsText,
      captionText: extras.captionText,
      exifText: extras.exifText,
      htmlContent: extras.htmlContent,
      images: images,
      pageUrl: pageUrl,
      postUrl: postUrlFromId(pageUrl, postId),
      pageNumber: parsePageNumberFromUrl(pageUrl),
    };
  }
  function parsePageNumberFromUrl(url) {
    const parsed = parseThreadPageUrl(url, threadIdFromUrl(url));
    if (parsed) return parsed.pageNumber;
    return 1;
  }
  /**
   * Parse pagination. Two modes:
   *  - Default: presence of <div class="pg"> with mixed <strong>/<a>.
   *  - Fallback: a known list of pages inferred from a non-empty "next" link.
   */
  function parsePagination(doc, pageUrl) {
    const result = {
      pageNumber: 1,
      previousUrl: null,
      nextUrl: null,
      lastPageNumber: 1,
    };
    const tid = threadIdFromUrl(pageUrl);
    const pgRoot = doc.querySelector("div.pg");
    if (!pgRoot) {
      // Fall back to known-current from URL.
      const pp = parsePageNumberFromUrl(pageUrl);
      result.pageNumber = pp;
      result.lastPageNumber = pp;
      return result;
    }
    const currentEl = pgRoot.querySelector("strong");
    if (currentEl) {
      const n = parseInt(normalizeWhitespace(currentEl.textContent), 10);
      if (!isNaN(n)) result.pageNumber = n;
    }
    const pgCount = pgRoot.querySelector("em");
    if (pgCount) {
      const total = parseInt(normalizeWhitespace(pgCount.textContent), 10);
      if (!isNaN(total)) result.lastPageNumber = total;
    }
    if (result.lastPageNumber === 1) {
      /* Fallback: legacy Discuz pagination uses / N 页 in a <span>. */
      const allSpans = pgRoot.querySelectorAll("span");
      for (let s = 0; s < allSpans.length; s++) {
        const m = (allSpans[s].textContent || "").match(/\/\s*(\d+)\s*\u9875/);
        if (m) {
          const t = parseInt(m[1], 10);
          if (!isNaN(t) && t > result.lastPageNumber) result.lastPageNumber = t;
          break;
        }
      }
    }
    const anchors = pgRoot.querySelectorAll("a");
    const numbered = [];
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const href = a.getAttribute("href") || "";
      const text = normalizeWhitespace(a.textContent);
      const parsedLink = tid ? parseThreadPageUrl(href, tid) : null;
      if (parsedLink && /^\d+$/.test(text)) {
        numbered.push({ pageNumber: parsedLink.pageNumber, url: parsedLink.url });
      }
      const np = a.querySelector("span, img");
      const nextish =
        (np && /\u4e0b\u4e00\u9875/.test(np.textContent || np.alt || "")) ||
        /\u4e0b\u4e00\u9875/.test(text);
      if (nextish || text === "\u00bb" || text === "\u203a" || text === "next") {
        if (parsedLink && !result.nextUrl) result.nextUrl = parsedLink.url;
      }
    }
    const cur = result.pageNumber;
    numbered.forEach(function (np) {
      if (np.pageNumber === cur - 1) result.previousUrl = np.url;
      if (np.pageNumber === cur + 1 && !result.nextUrl) result.nextUrl = np.url;
    });
    return result;
  }
  /**
   * Parse a whole document into a ParsedPage.
   * @param {Document} doc
   * @param {string} pageUrl
   * @param {boolean} includeExternalImages
   * @param {boolean} [hideQuotedImages]  When true, images inside quote blocks are excluded.
   */
  function parsePage(doc, pageUrl, includeExternalImages, hideQuotedImages) {
    const entries = findPostContainers(doc);
    const pagination = parsePagination(doc, pageUrl);
    const opOnlyUrl = entries.length ? findAuthorFilterUrl(entries[0].postEl, pageUrl) : null;
    const posts = [];
    for (let i = 0; i < entries.length; i++) {
      const post = parsePost(entries[i], pageUrl, i, includeExternalImages, hideQuotedImages);
      if (post && post.images.length) posts.push(post);
    }
    info(
      "Parsed",
      posts.length,
      "posts with images,",
      posts.reduce(function (a, p) {
        return a + p.images.length;
      }, 0),
      "total images."
    );
    return {
      url: pageUrl,
      pageNumber: pagination.pageNumber,
      posts: posts,
      previousUrl: pagination.previousUrl,
      nextUrl: pagination.nextUrl,
      lastPageNumber: pagination.lastPageNumber,
      opOnlyUrl: opOnlyUrl,
    };
  }

  // ---------------------------------------------------------------------------
  // 7. Styles (namespaced, reversible)
  // ---------------------------------------------------------------------------
  function styleText() {
    return `.${NS}-bar{position:sticky;top:0;z-index:2147483000;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;background:#f3f3f3;color:#444;border-bottom:1px solid #ddd;font:13px/1.4 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;}
  .${NS}-bar *{box-sizing:border-box;}
  .${NS}-seg{display:inline-flex;border:1px solid #ccc;border-radius:4px;overflow:hidden;}
  .${NS}-seg button{background:#fff;color:#666;border:0;padding:5px 12px;cursor:pointer;font:inherit;transition:background .15s,color .15s;}
  .${NS}-seg button+button{border-left:1px solid #ccc;}
  .${NS}-seg button:hover{background:#e8e8e8;}
  .${NS}-seg button[aria-pressed=\"true\"]{background:#a90000;color:#fff;font-weight:bold;}
  .${NS}-btn{background:#fff;color:#666;border:1px solid #ccc;border-radius:4px;padding:5px 10px;cursor:pointer;font:inherit;text-decoration:none;display:inline-block;transition:background .15s,color .15s;}
  .${NS}-btn[aria-pressed=\"true\"]{background:#a90000;color:#fff;font-weight:bold;}
  .${NS}-btn:disabled{opacity:.4;cursor:default;}
  .${NS}-bar a.${NS}-btn:hover,.${NS}-bar button:hover:not(:disabled){background:#e8e8e8;}
  .${NS}-bar :focus-visible{outline:2px solid #a90000;outline-offset:2px;}
  .${NS}-pageinfo{opacity:.8;}
  .${NS}-pagination{display:inline-block;}
  html.${NS}-view-gallery .${NS}-pagination{display:none !important;}
  .${NS}-jump{width:60px;padding:4px;border:1px solid #848484;border-radius:2px;background:#fff;color:#444;font:inherit;}
  .${NS}-spacer{flex:1 1 auto;}
  .${NS}-note{opacity:.65;font-size:12px;}
  .${NS}-summary{padding:8px 16px;background:#f3f3f3;color:#444;font:13px/1.5 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;border-bottom:1px solid #ddd;display:flex;gap:16px;flex-wrap:wrap;}
  .${NS}-summary strong{color:#a90000;font-weight:bold;}
  html.${NS}-view-gallery .chhg-native-hidden{display:none !important;}
  .${NS}-gallery-root{display:none;}
  html.${NS}-view-gallery .${NS}-gallery-root{display:block;}
  .${NS}-grid{padding:16px;background:#f8f8f8;column-count:3;column-gap:16px;}
  @media (max-width:700px){.${NS}-bar{align-items:stretch;}
  .${NS}-spacer{display:none;}.${NS}-pageinfo{flex:1 1 100%;}
  .${NS}-seg,.${NS}-seg button,.${NS}-btn{min-height:40px;}
  .${NS}-jump{width:72px;min-height:40px;}
  .${NS}-grid{column-count:1;}
  .${NS}-bar button,.${NS}-bar a.${NS}-btn{font-size:13px;}
  label.${NS}-btn{user-select:none;}
}
    .${NS}-card{display:inline-block;width:100%;vertical-align:top;background:#fff;border:1px solid #e0e0e0;border-radius:6px;overflow:hidden;color:#444;font:13px/1.4 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;margin-bottom:16px;page-break-inside:avoid;break-inside:avoid;transition:box-shadow .2s;}
  .${NS}-card:hover{box-shadow:0 2px 12px rgba(0,0,0,.1);}
  .${NS}-thumbwrap{position:relative;background:#f0f0f0;line-height:0;}
  .${NS}-thumb{display:block;width:100%;height:auto;object-fit:contain;background:#f0f0f0;}
  .${NS}-thumb.${NS}-broken{min-height:120px;}
  .${NS}-broken-label{position:absolute;inset:0;display:none;align-items:center;justify-content:center;color:#999;font-size:12px;text-align:center;padding:8px;}
  .${NS}-thumb.${NS}-broken + .${NS}-broken-label{display:flex;}
  .${NS}-meta{padding:8px 10px;display:flex;flex-direction:column;gap:4px;}
  .${NS}-author{font-weight:bold;color:#cc0000;}
  .${NS}-ts{font-size:11px;color:#999;}
  .${NS}-exif{font-size:11px;color:#888;white-space:pre-wrap;overflow-wrap:anywhere;}
  .${NS}-cardlinks{margin-top:auto;padding:8px 10px;display:flex;gap:12px;border-top:1px solid #eee;}
  .${NS}-cardlinks a{color:#a90000;text-decoration:none;font-size:12px;}
  .${NS}-cardlinks a:hover{text-decoration:underline;color:#cc0000;}
  html.${NS}-view-gallery .${NS}-meta{display:none;}
  .${NS}-empty{padding:32px 16px;color:#999;background:#f8f8f8;text-align:center;}
  html.${NS}-declutter .${NS}-declutter-hidden{display:none !important;}
  .${NS}-thumbbtn{display:block;width:100%;padding:0;margin:0;border:0;background:#f0f0f0;cursor:zoom-in;line-height:0;}
  .${NS}-thumbbtn:focus-visible{outline:2px solid #a90000;outline-offset:-2px;}
  dialog.${NS}-lightbox{padding:0;border:0;background:transparent;max-width:100vw;max-height:100vh;width:100vw;height:100vh;color:#eee;font:13px/1.45 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;overflow:hidden;}
  dialog.${NS}-lightbox::backdrop{background:rgba(0,0,0,.85);}
  dialog.${NS}-lightbox:not([open]){display:none;}
  .${NS}-lb-body{position:fixed;inset:0;display:flex;flex-direction:column;}
  .${NS}-lb-stage{position:relative;flex:1 1 auto;display:flex;align-items:center;justify-content:center;min-height:0;padding:56px 64px 8px;background:#000;}
  .${NS}-lb-img{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;background:#000;}
  .${NS}-lb-img.${NS}-broken{display:none;}
  .${NS}-lb-brokenmsg{display:none;color:#bbb;text-align:center;}
  .${NS}-lb-stage.${NS}-broken .${NS}-lb-brokenmsg{display:block;}
  .${NS}-lb-spin{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:36px;height:36px;border-radius:50%;border:3px solid #555;border-top-color:#a90000;animation:${NS}-spin 1s linear infinite;}
  .${NS}-lb-stage.${NS}-loaded .${NS}-lb-spin,.${NS}-lb-stage.${NS}-broken .${NS}-lb-spin{display:none;}
  @keyframes ${NS}-spin{to{transform:translate(-50%,-50%) rotate(360deg);}
}
  .${NS}-lb-btn{position:absolute;z-index:2;background:rgba(0,0,0,.5);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:6px;cursor:pointer;font:inherit;line-height:1;padding:0;display:flex;align-items:center;justify-content:center;}
  .${NS}-lb-btn:hover:not(:disabled){background:rgba(0,0,0,.75);}
  .${NS}-lb-btn:disabled{opacity:.3;cursor:default;}
  .${NS}-lb-btn:focus-visible{outline:2px solid #a90000;outline-offset:2px;}
  .${NS}-lb-close{top:10px;right:12px;width:40px;height:40px;font-size:22px;}
  .${NS}-lb-info-toggle{top:10px;right:60px;width:40px;height:40px;font-size:16px;}
  .${NS}-lb-nav{top:50%;transform:translateY(-50%);width:48px;height:64px;font-size:28px;}
  .${NS}-lb-prev{left:10px;}
  .${NS}-lb-next{right:10px;}
  .${NS}-lb-counter{position:absolute;top:16px;left:16px;z-index:2;background:rgba(0,0,0,.5);padding:4px 10px;border-radius:12px;font-size:12px;}
  .${NS}-lb-info{flex:0 0 auto;max-height:32vh;overflow:auto;background:rgba(16,16,16,.94);border-top:1px solid #333;padding:10px 16px 14px;display:flex;flex-direction:column;gap:6px;}
  .${NS}-lb-info.-hidden{display:none;}
  .${NS}-lb-info .${NS}-author{font-weight:bold;color:#e85555;font-size:14px;}
  .${NS}-lb-info .${NS}-ts{font-size:11px;color:#888;}
  .${NS}-lb-cap{color:#ccc;white-space:pre-wrap;overflow-wrap:anywhere;}
  .${NS}-lb-exif{color:#999;font:11px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;}
  .${NS}-lb-links{display:flex;gap:16px;flex-wrap:wrap;margin-top:2px;}
  .${NS}-lb-links a{color:#e06060;text-decoration:none;font-size:12px;}
  .${NS}-lb-links a:hover{text-decoration:underline;}
  dialog.${NS}-post-modal{padding:20px;border:1px solid #ddd;border-radius:8px;background:#fff;color:#444;max-width:820px;width:90vw;max-height:90vh;overflow:auto;font:13px/1.45 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;overscroll-behavior:none;}
  dialog.${NS}-post-modal::backdrop{background:rgba(0,0,0,.5);}
  dialog.${NS}-post-modal:not([open]){display:none;}
  .${NS}-post-close{position:absolute;top:10px;right:10px;width:32px;height:32px;font-size:18px;background:#f3f3f3;color:#444;border:1px solid #ccc;border-radius:4px;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2;}
  .${NS}-post-close:hover{background:#e8e8e8;}
  .${NS}-post-close:focus-visible{outline:2px solid #a90000;}
  .${NS}-post-header{margin-bottom:16px;padding-right:32px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;}
  .${NS}-post-header .${NS}-author{font-size:15px;font-weight:bold;color:#cc0000;}
  .${NS}-post-header .${NS}-ts{font-size:12px;color:#999;}
  .${NS}-post-content{line-height:1.5;overflow-wrap:anywhere;}
  .${NS}-post-content img{max-width:100%;height:auto;object-fit:contain;}
  .${NS}-post-content a{color:#a90000;}
  dialog.${NS}-help{padding:20px;border:1px solid #ddd;border-radius:8px;background:#fff;color:#444;max-width:600px;width:90vw;max-height:90vh;overflow:auto;overscroll-behavior:none;font:13px/1.5 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;}
  dialog.${NS}-help::backdrop{background:rgba(0,0,0,.5);}
  dialog.${NS}-help:not([open]){display:none;}
  .${NS}-help-title{margin:0 0 12px;padding-right:32px;font-size:18px;color:#cc0000;}
  .${NS}-help-close{position:absolute;top:10px;right:10px;width:32px;height:32px;font-size:18px;background:#f3f3f3;color:#444;border:1px solid #ccc;border-radius:4px;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2;}
  .${NS}-help-close:hover{background:#e8e8e8;}
  .${NS}-help-close:focus-visible{outline:2px solid #a90000;}
  .${NS}-help-section{margin:0 0 16px;}
  .${NS}-help-section h3{margin:0 0 6px;font-size:14px;color:#cc0000;}
  .${NS}-help-list{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;}
  .${NS}-help-list dt{font-family:ui-monospace,Menlo,Consolas,monospace;color:#a90000;white-space:nowrap;}
  .${NS}-help-list dd{margin:0;color:#666;}
  .${NS}-help-note{margin:8px 0 0;color:#999;font-size:12px;}
  .${NS}-noscroll{overflow:hidden !important;}
  @media (prefers-reduced-motion: reduce){.${NS}-lb-spin{animation:none;}
  .${NS}-card:hover{box-shadow:none;}
  .${NS}-thumbbtn{cursor:pointer;}
}`;
  }
  function injectStyles() {
    if (document.getElementById(NS + "-style")) return;
    const style = document.createElement("style");
    style.id = NS + "-style";
    style.textContent = styleText();
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // 8. Gallery renderer
  // ---------------------------------------------------------------------------
  function el(tag, cls, attrs) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, attrs[k]);
      });
    }
    return node;
  }
  function toGalleryItems(parsedPage) {
    const items = [];
    parsedPage.posts.forEach(function (post) {
      post.images.forEach(function (image) {
        items.push({ image: image, post: post });
      });
    });
    return items;
  }
  function buildCard(item, index, onOpen, onOpenPost) {
    const post = item.post;
    const image = item.image;
    const card = el("div", NS + "-card");
    const thumbWrap = el("div", NS + "-thumbwrap");
    const trigger = el("button", NS + "-thumbbtn", {
      type: "button",
      "aria-label": "View image " + (index + 1) + " by " + post.author,
    });
    if (typeof onOpen === "function") {
      trigger.addEventListener("click", function () {
        onOpen(index, trigger);
      });
    }
    const img = el("img", NS + "-thumb");
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = image.alt || post.author + " \u7167\u7247";
    if (image.width && image.height) {
      img.width = image.width;
      img.height = image.height;
    }
    img.src = image.fullUrl || image.thumbnailUrl;
    img.addEventListener("error", function () {
      img.classList.add(NS + "-broken");
    });
    const broken = el("div", NS + "-broken-label");
    broken.textContent = "\u56fe\u7247\u52a0\u8f7d\u5931\u8d25";
    trigger.appendChild(img);
    trigger.appendChild(broken);
    thumbWrap.appendChild(trigger);
    card.appendChild(thumbWrap);

    const meta = el("div", NS + "-meta");
    const author = el("div", NS + "-author");
    author.textContent = post.author;
    meta.appendChild(author);
    if (post.timestampText) {
      const ts = el("div", NS + "-ts");
      ts.textContent = post.timestampText;
      meta.appendChild(ts);
    }
    if (post.exifText) {
      const exif = el("div", NS + "-exif");
      exif.textContent = post.exifText;
      meta.appendChild(exif);
    }
    card.appendChild(meta);

    const links = el("div", NS + "-cardlinks");
    const postLink = el("a");
    postLink.href = post.postUrl || "javascript:void(0)";
    postLink.textContent = "\u6e90\u6587\u672c\u9605\u8bfb";
    if (typeof onOpenPost === "function") {
      postLink.addEventListener("click", function (e) {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        onOpenPost(post);
      });
    }
    links.appendChild(postLink);
    const fullLink = el("a");
    fullLink.href = image.fullUrl || image.thumbnailUrl;
    fullLink.target = "_blank";
    fullLink.rel = "noopener";
    fullLink.textContent = "\u539f\u56fe";
    links.appendChild(fullLink);
    card.appendChild(links);
    return card;
  }
  function createGallery(root, items, onOpen, onOpenPost) {
    root.textContent = "";
    const empty = el("div", NS + "-empty");
    empty.textContent =
      "\u672c\u9875\u672a\u53d1\u73b0\u53ef\u4ee5\u6d4f\u89c8\u7684\u56fe\u7247\u3002\u5207\u6362\u56de\u539f\u59cb\u8bba\u575b\u67e5\u770b\u3002";
    empty.style.display = items.length ? "none" : "";
    root.appendChild(empty);
    const grid = el("div", NS + "-grid");
    root.appendChild(grid);
    const live = items.slice();
    items.length = 0;
    function append(newItems) {
      const start = items.length;
      const frag = document.createDocumentFragment();
      newItems.forEach(function (it, offset) {
        frag.appendChild(buildCard(it, start + offset, onOpen, onOpenPost));
      });
      Array.prototype.push.apply(items, newItems);
      grid.appendChild(frag);
      empty.style.display = items.length ? "none" : "";
    }
    append(live);
    function clear() {
      items.length = 0;
      grid.textContent = "";
    }
    return { grid: grid, append: append, clear: clear };
  }

  // ---------------------------------------------------------------------------
  // 9. Lightbox controller
  // ---------------------------------------------------------------------------
  const FOCUSABLE =
    "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled])," +
    ' textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  // --- Shared dialog helpers ---
  function trapTab(dialog, e) {
    const nodes = Array.prototype.filter.call(dialog.querySelectorAll(FOCUSABLE), function (n) {
      return !n.disabled && n.offsetParent !== null && n.getAttribute("aria-hidden") !== "true";
    });
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }
  function createScrollLocker() {
    let wasLocked = false;
    let savedX = 0;
    let savedY = 0;
    return {
      isLocked: function () {
        return document.documentElement.classList.contains(NS + "-noscroll");
      },
      lock: function () {
        wasLocked = this.isLocked();
        if (!wasLocked) {
          savedX = window.scrollX || window.pageXOffset || document.documentElement.scrollLeft || 0;
          savedY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
          document.documentElement.classList.add(NS + "-noscroll");
          document.body.classList.add(NS + "-noscroll");
        }
      },
      unlock: function () {
        document.documentElement.classList.remove(NS + "-noscroll");
        document.body.classList.remove(NS + "-noscroll");
        if (!wasLocked) window.scrollTo(savedX, savedY);
      },
    };
  }
  function createLightbox(items, onOpenPost) {
    let dialog,
      stage,
      imgEl,
      counterEl,
      prevBtn,
      nextBtn,
      closeBtn,
      infoToggleBtn,
      authorEl,
      tsEl,
      exifEl,
      capEl,
      postLink,
      origLink,
      infoEl;
    let current = -1;
    let lastFocused = null;
    let infoVisible = false;
    const locker = createScrollLocker();
    let loadToken = 0;
    let lastWheelNav = 0; // Timestamp of the last wheel-triggered navigation
    function build() {
      const wrap = document.createElement("div");
      wrap.innerHTML =
        '<dialog class="' +
        NS +
        '-lightbox" aria-label="Image viewer">' +
        '<div class="' +
        NS +
        '-lb-body">' +
        '<div class="' +
        NS +
        '-lb-counter" aria-hidden="true"></div>' +
        '<button type="button" class="' +
        NS +
        "-lb-btn " +
        NS +
        '-lb-close" aria-label="Close image viewer">\u2715</button>' +
        '<button type="button" class="' +
        NS +
        "-lb-btn " +
        NS +
        '-lb-info-toggle" aria-label="Toggle info panel" aria-pressed="true">\u2139</button>' +
        '<div class="' +
        NS +
        '-lb-stage">' +
        '<button type="button" class="' +
        NS +
        "-lb-btn " +
        NS +
        "-lb-nav " +
        NS +
        '-lb-prev" aria-label="Previous image">\u2039</button>' +
        '<div class="' +
        NS +
        '-lb-spin" aria-hidden="true"></div>' +
        '<img class="' +
        NS +
        '-lb-img" decoding="async">' +
        '<div class="' +
        NS +
        '-lb-brokenmsg">\u56fe\u7247\u52a0\u8f7d\u5931\u8d25\u3002\u53ef\u70b9\u51fb\u300c\u539f\u56fe\u300d\u6253\u5f00\u6216\u4f7f\u7528\u7bad\u5934\u7ee7\u7eed\u67e5\u770b\u3002</div>' +
        '<button type="button" class="' +
        NS +
        "-lb-btn " +
        NS +
        "-lb-nav " +
        NS +
        '-lb-next" aria-label="Next image">\u203a</button>' +
        "</div>" +
        '<div class="' +
        NS +
        '-lb-info" aria-live="polite" aria-atomic="true">' +
        '<div class="' +
        NS +
        '-author"></div>' +
        '<div class="' +
        NS +
        '-ts"></div>' +
        '<div class="' +
        NS +
        '-lb-exif"></div>' +
        '<div class="' +
        NS +
        '-lb-cap"></div>' +
        '<div class="' +
        NS +
        '-lb-links">' +
        '<a href="#">\u6e90\u5e16\u5b50</a>' +
        '<a target="_blank" rel="noopener">\u539f\u56fe</a>' +
        "</div>" +
        "</div>" +
        "</div>" +
        "</dialog>";
      dialog = wrap.firstChild;
      counterEl = dialog.querySelector("." + NS + "-lb-counter");
      closeBtn = dialog.querySelector("." + NS + "-lb-close");
      infoToggleBtn = dialog.querySelector("." + NS + "-lb-info-toggle");
      stage = dialog.querySelector("." + NS + "-lb-stage");
      prevBtn = dialog.querySelector("." + NS + "-lb-prev");
      nextBtn = dialog.querySelector("." + NS + "-lb-next");
      imgEl = dialog.querySelector("." + NS + "-lb-img");
      infoEl = dialog.querySelector("." + NS + "-lb-info");
      authorEl = infoEl.querySelector("." + NS + "-author");
      tsEl = infoEl.querySelector("." + NS + "-ts");
      exifEl = infoEl.querySelector("." + NS + "-lb-exif");
      capEl = infoEl.querySelector("." + NS + "-lb-cap");
      postLink = infoEl.querySelector("a:first-of-type");
      origLink = infoEl.querySelector("a:last-of-type");
      closeBtn.addEventListener("click", close);
      infoToggleBtn.addEventListener("click", toggleInfo);
      prevBtn.addEventListener("click", function () {
        show(current - 1);
      });
      nextBtn.addEventListener("click", function () {
        show(current + 1);
      });
      if (typeof onOpenPost === "function") {
        postLink.addEventListener("click", function (e) {
          if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          if (items[current]) onOpenPost(items[current].post);
        });
      }
      dialog.addEventListener("keydown", onKeydown);
      dialog.addEventListener("cancel", function (e) {
        e.preventDefault();
        close();
      });
      dialog.addEventListener("click", function (e) {
        if (e.target === dialog) close();
      });
      dialog.addEventListener("close", function () {
        locker.unlock();
      });

      // Mouse wheel: scroll down = next image, scroll up = previous image,
      // mirroring the arrow keys. Only this lightbox consumes wheel input;
      // the page and every other dialog keep their native scrolling.
      dialog.addEventListener(
        "wheel",
        function (e) {
          // Never hijack zoom (ctrl/cmd+wheel) or horizontal panning (shift+wheel).
          if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
          // Ignore sub-pixel deltas (e.g. trackpad inertia fade-outs).
          if (Math.abs(e.deltaY) < 1) return;
          // A long caption/EXIF/info panel can scroll; let it win when hovered.
          if (e.target && e.target.closest) {
            const info = e.target.closest("." + NS + "-lb-info");
            if (info && info.scrollHeight > info.clientHeight) return;
          }
          e.preventDefault();
          // Debounce so one quick wheel gesture advances a single image.
          const now = Date.now();
          if (now - lastWheelNav < WHEEL_NAV_COOLDOWN_MS) return;
          lastWheelNav = now;
          if (e.deltaY > 0) {
            if (current < items.length - 1) show(current + 1);
          } else if (current > 0) {
            show(current - 1);
          }
        },
        { passive: false }
      );
      document.body.appendChild(dialog);
    }
    function preload(index) {
      if (index < 0 || index >= items.length) return;
      const it = items[index];
      const url = (it.image && (it.image.fullUrl || it.image.thumbnailUrl)) || "";
      if (!url) return;
      const pre = new Image();
      pre.decoding = "async";
      pre.src = url;
    }
    function show(index) {
      if (index < 0 || index >= items.length) return;
      current = index;
      const item = items[index];
      const image = item.image;
      const post = item.post;
      const token = ++loadToken;
      stage.classList.remove(NS + "-loaded", NS + "-broken");
      const nextImg = document.createElement("img");
      nextImg.className = NS + "-lb-img";
      nextImg.decoding = "async";
      nextImg.alt = image.alt || post.author + " photo";
      const fullUrl = image.fullUrl || image.thumbnailUrl;
      nextImg.addEventListener("load", function () {
        if (token !== loadToken) return;
        stage.classList.add(NS + "-loaded");
      });
      nextImg.addEventListener("error", function () {
        if (token !== loadToken) return;
        nextImg.classList.add(NS + "-broken");
        stage.classList.add(NS + "-broken");
      });
      stage.replaceChild(nextImg, imgEl);
      imgEl = nextImg;
      imgEl.src = fullUrl;
      if (imgEl.complete && imgEl.naturalWidth > 0 && token === loadToken) {
        stage.classList.add(NS + "-loaded");
      }
      counterEl.textContent = index + 1 + " / " + items.length;
      authorEl.textContent = post.author;
      if (post.timestampText) {
        tsEl.textContent = post.timestampText;
        tsEl.style.display = "";
      } else {
        tsEl.style.display = "none";
      }
      if (post.exifText) {
        exifEl.textContent = post.exifText;
        exifEl.style.display = "";
      } else {
        exifEl.style.display = "none";
      }
      if (post.captionText) {
        capEl.textContent = post.captionText;
        capEl.style.display = "";
      } else {
        capEl.style.display = "none";
      }
      if (post.postUrl) {
        postLink.href = post.postUrl;
        postLink.style.display = "";
      } else {
        postLink.style.display = "none";
      }
      origLink.href = fullUrl;
      prevBtn.disabled = index <= 0;
      nextBtn.disabled = index >= items.length - 1;
      function preloadNeighbors() {
        if (token !== loadToken) return;
        preload(index + 1);
        preload(index - 1);
      }
      if (imgEl.complete) preloadNeighbors();
      else {
        imgEl.addEventListener("load", preloadNeighbors, { once: true });
        imgEl.addEventListener("error", preloadNeighbors, { once: true });
      }
      if (document.activeElement === prevBtn && prevBtn.disabled) nextBtn.focus();
      else if (document.activeElement === nextBtn && nextBtn.disabled) prevBtn.focus();
    }
    function onKeydown(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (current > 0) show(current - 1);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (current < items.length - 1) show(current + 1);
        return;
      }
      if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        toggleInfo();
        return;
      }
      if (e.key === "Tab") trapTab(dialog, e);
    }
    function toggleInfo() {
      infoVisible = !infoVisible;
      infoEl.classList.toggle("-hidden", !infoVisible);
      infoToggleBtn.setAttribute("aria-pressed", String(infoVisible));
    }
    function refreshItems() {
      const isOpen = dialog && (dialog.open || dialog.hasAttribute("open"));
      if (!isOpen || current < 0) return;
      counterEl.textContent = current + 1 + " / " + items.length;
      prevBtn.disabled = current <= 0;
      nextBtn.disabled = current >= items.length - 1;
      preload(current + 1);
      preload(current - 1);
    }
    function updateItems(newItems) {
      items.length = 0;
      Array.prototype.push.apply(items, newItems);
      refreshItems();
    }
    function open(index, trigger) {
      if (!items.length || index < 0 || index >= items.length) return;
      if (!dialog) build();
      lastFocused =
        trigger && trigger.focus
          ? trigger
          : document.activeElement && document.activeElement.focus
            ? document.activeElement
            : null;
      locker.lock();
      show(index);
      infoVisible = false;
      infoEl.classList.add("-hidden");
      infoToggleBtn.setAttribute("aria-pressed", "false");
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
      }
      closeBtn.focus();
    }
    function close() {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
      loadToken++;
      imgEl.removeAttribute("src");
      locker.unlock();
      if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
      lastFocused = null;
    }
    return { open: open, close: close, refreshItems: refreshItems, updateItems: updateItems };
  }

  // ---------------------------------------------------------------------------
  // 10. Source-post modal
  // ---------------------------------------------------------------------------
  function createPostModal() {
    let dialog, closeBtn, authorEl, tsEl, exifEl, contentEl;
    const locker = createScrollLocker();
    let lastFocused = null;
    function build() {
      const wrap = document.createElement("div");
      wrap.innerHTML =
        '<dialog class="' +
        NS +
        '-post-modal" aria-label="Source post">' +
        '<button type="button" class="' +
        NS +
        '-post-close" aria-label="Close post">\u2715</button>' +
        '<div class="' +
        NS +
        '-post-header">' +
        '<span class="' +
        NS +
        '-author"></span>' +
        " \u2022 " +
        '<span class="' +
        NS +
        '-ts"></span>' +
        " " +
        '<span class="' +
        NS +
        '-lb-exif"></span>' +
        "</div>" +
        '<div class="' +
        NS +
        '-post-content"></div>' +
        "</dialog>";
      dialog = wrap.firstChild;
      closeBtn = dialog.querySelector("." + NS + "-post-close");
      authorEl = dialog.querySelector("." + NS + "-author");
      tsEl = dialog.querySelector("." + NS + "-ts");
      exifEl = dialog.querySelector("." + NS + "-lb-exif");
      contentEl = dialog.querySelector("." + NS + "-post-content");
      closeBtn.addEventListener("click", close);
      dialog.addEventListener("click", function (e) {
        if (e.target === dialog) close();
      });
      dialog.addEventListener("cancel", function (e) {
        e.preventDefault();
        close();
      });
      dialog.addEventListener("keydown", function (e) {
        if (e.key === "Tab") trapTab(dialog, e);
      });
      document.body.appendChild(dialog);
    }
    function close() {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
      if (!document.querySelector("dialog." + NS + "-lightbox[open]")) {
        locker.unlock();
      }
      if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
      lastFocused = null;
    }
    function open(post) {
      if (!dialog) build();
      lastFocused =
        document.activeElement && document.activeElement.focus ? document.activeElement : null;
      locker.lock();
      authorEl.textContent = post.author || "Unknown";
      tsEl.textContent = post.timestampText || "";
      exifEl.textContent = post.exifText || "";
      exifEl.style.display = post.exifText ? "" : "none";
      contentEl.innerHTML = post.htmlContent || "";
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
      }
      closeBtn.focus();
    }
    return { open: open, close: close };
  }

  // ---------------------------------------------------------------------------
  // 11. Help modal
  // ---------------------------------------------------------------------------
  function shortcutList() {
    return [
      {
        keys: "?",
        desc: "\u663e\u793a\u5feb\u6377\u952e\u8bf4\u660e",
        group: "\u603b\u4f53",
      },
      {
        keys: "f",
        desc: "\u5207\u6362\u56de\u539f\u59cb\u8bba\u575b\u67e5\u770b",
        group: "\u603b\u4f53",
      },
      { keys: "g", desc: "\u5207\u6362\u5230\u753b\u5eca\u6a21\u5f0f", group: "\u603b\u4f53" },
      {
        keys: "d",
        desc: "\u9690\u85cf\u989d\u5916\u5143\u7d20\uff08\u7b7e\u540d/\u7f51\u4e0a\uff09",
        group: "\u603b\u4f53",
      },
      {
        keys: "o",
        desc: "\u53ea\u770b\u697c\u4e3b\u53d1\u7684\u56fe\u7247",
        group: "\u603b\u4f53",
      },
      {
        keys: "q",
        desc: "\u9690\u85cf\u88ab\u5f15\u7528\u7684\u56fe\u7247",
        group: "\u603b\u4f53",
      },
      { keys: "p", desc: "\u8bba\u575b\u89c6\u56fe\u4e0a\u4e00\u9875", group: "\u5206\u9875" },
      { keys: "n", desc: "\u8bba\u575b\u89c6\u56fe\u4e0b\u4e00\u9875", group: "\u5206\u9875" },
      {
        keys: "Enter",
        desc: "\u5728\u9875\u7801\u8f93\u5165\u6846\u6309\u56de\u8f66\u8df3\u8f6c",
        group: "\u5206\u9875",
      },
      {
        keys: "Esc",
        desc: "\u5173\u95ed\u706f\u7bb1\uff0f\u6e90\u5e16\u5bf9\u8bdd\u6846\uff0f\u8bf4\u660e",
        group: "\u5bf9\u8bdd\u6846",
      },
      {
        keys: "\u2190 / \u2192",
        desc: "\u4e0a\uff0f\u4e0b\u4e00\u5f20\u56fe",
        group: "\u5bf9\u8bdd\u6846",
      },
      {
        keys: "\u9f20\u6807\u6eda\u8f6e \u2193 / \u2191",
        desc: "\u4e0a\uff0f\u4e0b\u4e00\u5f20\u56fe",
        group: "\u5bf9\u8bdd\u6846",
      },
      {
        keys: "i",
        desc: "\u5728\u706f\u7bb1\u4e2d\u9690\u85cf\uff0f\u663e\u793a\u4fe1\u606f\u9762\u677f",
        group: "\u5bf9\u8bdd\u6846",
      },
      {
        keys: "Tab",
        desc: "\u5728\u5bf9\u8bdd\u6846\u5185\u5faa\u73af\u79fb\u52a8\u7126\u70b9",
        group: "\u5bf9\u8bdd\u6846",
      },
    ];
  }
  function createHelpModal() {
    let dialog, closeBtn;
    let lastFocused = null;
    const locker = createScrollLocker();
    function build() {
      let shortcutsHtml = "";
      const groups = {};
      shortcutList().forEach(function (s) {
        (groups[s.group] = groups[s.group] || []).push(s);
      });
      Object.keys(groups).forEach(function (groupName) {
        shortcutsHtml +=
          '<section class="' +
          NS +
          '-help-section"><h3>' +
          groupName +
          '</h3><dl class="' +
          NS +
          '-help-list">';
        groups[groupName].forEach(function (s) {
          shortcutsHtml += "<dt>" + s.keys + "</dt><dd>" + s.desc + "</dd>";
        });
        shortcutsHtml += "</dl></section>";
      });
      const wrap = document.createElement("div");
      wrap.innerHTML =
        '<dialog class="' +
        NS +
        '-help" aria-label="\u5feb\u6377\u952e\u8bf4\u660e">' +
        '<button type="button" class="' +
        NS +
        '-help-close" aria-label="Close help">\u2715</button>' +
        '<h2 class="' +
        NS +
        '-help-title">\u5feb\u6377\u952e\u8bf4\u660e</h2>' +
        "<div>" +
        shortcutsHtml +
        '<p class="' +
        NS +
        '-help-note">\u8bf4\u660e\uff1a\u5feb\u6377\u952e\u4ec5\u5728\u4efb\u4f55\u5bf9\u8bdd\u6846\u672a\u6253\u5f00\u4e14\u7126\u70b9\u4e0d\u5728\u8f93\u5165\u6846\u65f6\u751f\u6548\u3002</p>' +
        "</div>" +
        "</dialog>";
      dialog = wrap.firstChild;
      closeBtn = dialog.querySelector("." + NS + "-help-close");
      closeBtn.addEventListener("click", close);
      document.body.appendChild(dialog);
      dialog.addEventListener("click", function (e) {
        if (e.target === dialog) close();
      });
      dialog.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          e.preventDefault();
          close();
        } else if (e.key === "Tab") {
          trapTab(dialog, e);
        }
      });
    }
    function close() {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
      locker.unlock();
      if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
      lastFocused = null;
    }
    function open() {
      if (!dialog) build();
      lastFocused =
        document.activeElement && document.activeElement.focus ? document.activeElement : null;
      locker.lock();
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
      }
      closeBtn.focus();
    }
    return { open: open, close: close };
  }

  // ---------------------------------------------------------------------------
  // 12. Control bar + view switching
  // ---------------------------------------------------------------------------
  function applyView(settings) {
    const root = document.documentElement;
    if (settings.view === "gallery") root.classList.add(NS + "-view-gallery");
    else root.classList.remove(NS + "-view-gallery");
  }
  function applyDeclutter(settings) {
    const root = document.documentElement;
    if (settings.declutter) root.classList.add(NS + "-declutter");
    else root.classList.remove(NS + "-declutter");
  }
  function applyModClutter() {
    // Add a CSS rule that hides forum noise when declutter is on.
    const style = document.createElement("style");
    style.id = NS + "-declutter-style";
    ((style.textContent =
      "html." +
      NS +
      "-declutter .sign," +
      "html." +
      NS +
      "-declutter .signature," +
      "html." +
      NS +
      "-declutter .poster .rank," +
      "html." +
      NS +
      "-declutter .authi .xg1{padding-right:0!important;}" +
      "html." +
      NS +
      "-declutter .psth," +
      "html." +
      NS +
      "-declutter .pi," +
      "html." +
      NS +
      "-declutter .plhin .plc .pls .pil," +
      "html." +
      NS +
      "-declutter #pt," +
      "html." +
      NS +
      "-declutter .tl[data-injected='forum-chrome']{display:none!important;}"),
      /* .bm (#postlist) and .pct/.wp are ancestor containers — only hide in gallery view */
      "html." +
        NS +
        "-view-gallery." +
        NS +
        "-declutter .bm," +
        "html." +
        NS +
        "-view-gallery." +
        NS +
        "-declutter .pct," +
        "html." +
        NS +
        "-view-gallery." +
        NS +
        "-declutter .wp{display:none!important;}");
    if (document.getElementById(NS + "-declutter-style")) return;
    document.head.appendChild(style);
  }
  /**
   * Wrap the existing thread content with a marker class so the gallery-view
   * CSS hides it. Discuz renders the thread inside one big wrapper element;
   * we look for it via plausible selectors.
   */
  function hideNativeWhenGallery() {
    const candidates = [
      "#postlist", // chiphell & many Discuz threads
      ".t table", // fallback
      "[id^='postlist_']",
      "form#moderate",
      ".plhin",
    ];
    const markerCls = NS + "-native-hidden";
    for (let i = 0; i < candidates.length; i++) {
      const els = document.querySelectorAll(candidates[i]);
      if (els && els.length) {
        els.forEach(function (el) {
          el.classList.add(markerCls);
        });
        if (i === 0) {
          // The pagination block (`div.pg`) and footer `pgbtn` may live outside
          // #postlist. Class-hide them explicitly so they vanish with the body.
          document
            .querySelectorAll("div.pg, .pgbtn, #fd_page_top, #fd_page_bottom")
            .forEach(function (el) {
              el.classList.add(markerCls);
            });
          return;
        }
      }
    }
  }
  function buildControlBar(settings, ctx) {
    const bar = el("div", NS + "-bar");
    const seg = el("div", NS + "-seg", { role: "group" });
    const forumBtn = el("button", null, {
      type: "button",
      "aria-label": "Show forum view",
    });
    forumBtn.textContent = "\u8bba\u575b";
    const galleryBtn = el("button", null, {
      type: "button",
      "aria-label": "Show gallery view",
    });
    galleryBtn.textContent = "\u753b\u5eca";
    seg.appendChild(forumBtn);
    seg.appendChild(galleryBtn);
    bar.appendChild(seg);

    const declutterBtn = el("button", NS + "-btn", { type: "button" });
    declutterBtn.textContent = "\u9690\u85cf\u5143\u7d20";
    bar.appendChild(declutterBtn);

    const externalBtn = el("button", NS + "-btn", { type: "button" });
    externalBtn.textContent = "\u5916\u90e8\u56fe";
    bar.appendChild(externalBtn);

    const opOnlyBtn = el("button", NS + "-btn", { type: "button" });
    opOnlyBtn.textContent = "\u53ea\u770b\u697c\u4e3b";
    bar.appendChild(opOnlyBtn);

    const quotedBtn = el("button", NS + "-btn", { type: "button" });
    quotedBtn.textContent = "\u9690\u85cf\u5f15\u7528";
    bar.appendChild(quotedBtn);

    const spacer = el("div", NS + "-spacer");
    bar.appendChild(spacer);

    const pageInfo = el("span", NS + "-pageinfo");
    pageInfo.textContent =
      "\u7b2c " + ctx.pageNumber + " / " + (ctx.lastPageNumber || "?") + " \u9875";
    bar.appendChild(pageInfo);

    if (ctx.previousUrl) {
      const prevBtn = el("a", NS + "-btn", { href: ctx.previousUrl });
      prevBtn.classList.add(NS + "-pagination");
      prevBtn.textContent = "\u2039 \u4e0a\u4e00\u9875";
      bar.appendChild(prevBtn);
    }
    if (ctx.nextUrl) {
      const nextBtn = el("a", NS + "-btn", { href: ctx.nextUrl });
      nextBtn.classList.add(NS + "-pagination");
      nextBtn.textContent = "\u4e0b\u4e00\u9875 \u203a";
      bar.appendChild(nextBtn);
    }
    const jumpLabel = el("label", NS + "-btn");
    jumpLabel.classList.add(NS + "-pagination");
    const jumpInput = el("input", NS + "-jump", {
      type: "number",
      min: "1",
      max: String(ctx.lastPageNumber || 99),
      placeholder: "\u8df3\u8f6c",
      "aria-label": "Jump to page",
    });
    jumpLabel.style.padding = "0";
    const jumpText = el("span", null, {});
    jumpText.textContent = "Go";
    jumpLabel.appendChild(jumpInput);
    jumpLabel.appendChild(document.createTextNode(" "));
    const goBtn = el("button", NS + "-btn", { type: "button" });
    goBtn.classList.add(NS + "-pagination");
    goBtn.textContent = "\u8df3\u8f6c";
    goBtn.addEventListener("click", goToPage);
    bar.appendChild(jumpLabel);
    bar.appendChild(goBtn);

    const helpBtn = el("button", NS + "-btn", { type: "button" });
    helpBtn.textContent = "?";
    helpBtn.title = "Keyboard shortcuts";
    helpBtn.addEventListener("click", function () {
      ctx.helpModal.open();
    });
    bar.appendChild(helpBtn);

    function syncToggles() {
      forumBtn.setAttribute("aria-pressed", String(settings.view === "forum"));
      galleryBtn.setAttribute("aria-pressed", String(settings.view === "gallery"));
      declutterBtn.setAttribute("aria-pressed", String(settings.declutter));
      externalBtn.setAttribute("aria-pressed", String(settings.includeExternalImages));
      opOnlyBtn.setAttribute("aria-pressed", String(settings.opOnly));
      quotedBtn.setAttribute("aria-pressed", String(settings.hideQuotedImages));
    }
    forumBtn.addEventListener("click", function () {
      settings.view = "forum";
      saveSettings(settings);
      applyView(settings);
      syncToggles();
    });
    galleryBtn.addEventListener("click", function () {
      settings.view = "gallery";
      saveSettings(settings);
      applyView(settings);
      syncToggles();
    });
    declutterBtn.addEventListener("click", function () {
      settings.declutter = !settings.declutter;
      saveSettings(settings);
      applyDeclutter(settings);
      syncToggles();
    });
    externalBtn.addEventListener("click", function () {
      settings.includeExternalImages = !settings.includeExternalImages;
      saveSettings(settings);
      // Re-parse after either change so excluded images can be restored too.
      ctx.reparseRequest && ctx.reparseRequest();
      syncToggles();
    });
    function goToOpOnly() {
      const currentAuthorId = authorIdFromUrl(location.href);
      const opAuthorId = authorIdFromUrl(ctx.opOnlyUrl);
      if (currentAuthorId && (!opAuthorId || currentAuthorId === opAuthorId)) {
        settings.opOnly = false;
        saveSettings(settings);
        location.href = removeAuthorIdFromUrl(location.href);
        return;
      }
      if (ctx.opOnlyUrl) {
        settings.opOnly = true;
        saveSettings(settings);
        location.href = ctx.opOnlyUrl;
        return;
      }
      settings.opOnly = !settings.opOnly;
      saveSettings(settings);
      ctx.filterChanged && ctx.filterChanged();
      syncToggles();
    }
    opOnlyBtn.addEventListener("click", goToOpOnly);
    quotedBtn.addEventListener("click", function () {
      settings.hideQuotedImages = !settings.hideQuotedImages;
      saveSettings(settings);
      ctx.reparseRequest && ctx.reparseRequest();
      syncToggles();
    });
    function goToPage() {
      if (settings.view === "gallery") return;
      const v = parseInt(jumpInput.value, 10);
      if (!v || v < 1) return;
      const targetUrl = ctx.buildPageUrl && ctx.buildPageUrl(v);
      if (targetUrl) location.href = targetUrl;
    }
    jumpInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        goToPage();
      }
    });

    syncToggles();
    return { bar: bar, syncToggles: syncToggles, toggleOpOnly: goToOpOnly };
  }

  // ---------------------------------------------------------------------------
  // 13. Pagination helpers
  // ---------------------------------------------------------------------------
  function buildPageUrlForLegacy(tid, pageNumber) {
    return "/forum.php?mod=viewthread&tid=" + tid + "&extra=page%3D1&page=" + pageNumber;
  }
  function buildPageUrlForRewrite(tid, pageNumber) {
    return "/thread-" + tid + "-" + pageNumber + "-1.html";
  }
  function buildPageUrl(tid, pageNumber, isRewrite) {
    if (isRewrite) return buildPageUrlForRewrite(tid, pageNumber);
    return buildPageUrlForLegacy(tid, pageNumber);
  }

  // ---------------------------------------------------------------------------
  // 15. Boot
  // ---------------------------------------------------------------------------
  function initReal() {
    const settings = loadSettings();
    injectStyles();
    applyModClutter();
    applyDeclutter(settings);

    const parsed = parsePage(
      document,
      location.href,
      settings.includeExternalImages,
      settings.hideQuotedImages
    );
    const currentAuthorId = authorIdFromUrl(location.href);
    const opAuthorId = authorIdFromUrl(parsed.opOnlyUrl);
    if (currentAuthorId && opAuthorId && currentAuthorId === opAuthorId) {
      settings.opOnly = true;
    }
    const flat = toGalleryItems(parsed);
    const galleryRoot = el("div", NS + "-gallery-root");
    const factory = {
      parsed: parsed,
      flat: flat,
      settings: settings,
      nextPageLoadInFlight: false,
      galleryRoot: galleryRoot,
    };
    const gallery = createGallery(
      galleryRoot,
      flat.slice(),
      function (idx, trigger) {
        factory.lightbox.open(idx, trigger);
      },
      function (post) {
        factory.postModal.open(post);
      }
    );
    factory.gallery = gallery;
    factory.lightbox = createLightbox(flat, function (post) {
      factory.postModal.open(post);
    });
    factory.postModal = createPostModal();
    factory.helpModal = createHelpModal();
    let cancelPendingReparse = function () {};
    function requestReparse() {
      cancelPendingReparse();
      reparseGallery();
    }
    function reparseGallery() {
      const fresh = parsePage(
        document,
        location.href,
        factory.settings.includeExternalImages,
        factory.settings.hideQuotedImages
      );
      factory.parsed.posts = fresh.posts;
      factory.flat = toGalleryItems(fresh);
      factory.lightbox.updateItems(factory.flat);
      factory.gallery.clear();
      factory.gallery.append(factory.flat.slice());
      const countEl = summary.querySelector("." + NS + "-count");
      if (countEl) countEl.textContent = factory.flat.length;
    }

    /**
     * Watch for dynamically inserted images (Chiphell loads attachment images
     * via JavaScript after the initial HTML — only ~10 placeholder <img> tags
     * are in the server-rendered HTML; JS inserts the rest and replaces
     * src="static/image/common/none.gif" with real CDN URLs).
     */
    function setupMutationObserver() {
      let pendingReparse = null;
      const observerConfig = {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["src", "file"],
      };
      const ownedUiSelector =
        "." +
        NS +
        "-bar, ." +
        NS +
        "-gallery-root, dialog." +
        NS +
        "-lightbox, dialog." +
        NS +
        "-post-modal, dialog." +
        NS +
        "-help";
      function belongsToOwnedUi(node) {
        return (
          node &&
          node.nodeType === 1 &&
          (node.matches(ownedUiSelector) || !!node.closest(ownedUiSelector))
        );
      }
      const observer = new MutationObserver(function (mutations) {
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (belongsToOwnedUi(m.target)) continue;
          if (m.type === "childList") {
            for (let j = 0; j < m.addedNodes.length; j++) {
              const n = m.addedNodes[j];
              if (belongsToOwnedUi(n)) continue;
              if (
                n.nodeType === 1 &&
                (n.tagName === "IMG" || (n.querySelector && n.querySelector("img")))
              ) {
                scheduleReparse();
                return;
              }
            }
          } else if (m.type === "attributes" && m.target.tagName === "IMG") {
            scheduleReparse();
            return;
          }
        }
      });
      cancelPendingReparse = function () {
        if (!pendingReparse) return;
        clearTimeout(pendingReparse);
        pendingReparse = null;
      };
      function scheduleReparse() {
        cancelPendingReparse();
        pendingReparse = setTimeout(function () {
          pendingReparse = null;
          observer.disconnect();
          try {
            reparseGallery();
          } finally {
            observer.observe(document.body, observerConfig);
          }
        }, 500);
      }
      observer.observe(document.body, observerConfig);
    }

    const tid = threadIdFromUrl(location.href) || "";
    const isRewrite = PATHNAME_REWRITE_RE.test(location.pathname);
    factory.buildPageUrl = function (target) {
      return buildPageUrl(tid, target, isRewrite);
    };
    const bar = buildControlBar(settings, {
      pageNumber: parsed.pageNumber,
      lastPageNumber: parsed.lastPageNumber,
      previousUrl: parsed.previousUrl,
      nextUrl: parsed.nextUrl,
      opOnlyUrl: parsed.opOnlyUrl,
      gateway: null,
      buildPageUrl: factory.buildPageUrl,
      helpModal: factory.helpModal,
      reparseRequest: requestReparse,
      filterChanged: function () {
        updateOpOnlyVisibility();
      },
    });
    factory.bar = bar;
    factory.bar.bar.classList.add(NS + "-real-bar");
    const order = [];
    const cardData = [];
    flat.forEach(function (it, idx) {
      order.push(it);
      cardData.push(it);
    });

    function isHidden(item) {
      if (settings.opOnly && parsed.posts.length && item.post.author !== parsed.posts[0].author)
        return true;
      return false;
    }
    function updateOpOnlyVisibility() {
      const grid = factory.gallery.grid;
      const cards = grid.children;
      const items = factory.flat;
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (i < items.length && isHidden(items[i])) {
          card.style.display = "none";
        } else {
          card.style.display = "";
        }
      }
    }

    hideNativeWhenGallery();
    document.body.insertBefore(bar.bar, document.body.firstChild);
    const summary = el("div", NS + "-summary");
    const titleEl = document.querySelector("#thread_subject, h1.ts, #nv_first strong");
    const titleText = titleEl
      ? normalizeWhitespace(titleEl.textContent) || "Chiphell thread"
      : "Chiphell thread";
    summary.innerHTML =
      "\u4e3b\u9898\uff1a<strong>" +
      escapeHtml(titleText) +
      "</strong> \u00b7 \u7b2c " +
      parsed.pageNumber +
      " / " +
      (parsed.lastPageNumber || "?") +
      ' \u9875 \u00b7 \u56fe\u7247\uff1a<strong class="' +
      NS +
      '-count">' +
      flat.length +
      "</strong>";
    galleryRoot.appendChild(summary);
    galleryRoot.appendChild(gallery.grid);
    document.body.insertBefore(galleryRoot, document.body.firstChild);

    document.addEventListener("keydown", function (e) {
      if (!e) return;
      const tgt = e.target;
      if (tgt && /input|textarea|select/i.test(tgt.tagName)) return;
      if ((tgt && tgt.isContentEditable) || e.altKey || e.ctrlKey || e.metaKey) return;
      const openDialog = document.querySelector(
        "dialog." +
          NS +
          "-lightbox[open], dialog." +
          NS +
          "-post-modal[open], dialog." +
          NS +
          "-help[open]"
      );
      if (openDialog) return;
      if (e.key === "?") {
        factory.helpModal.open();
        e.preventDefault();
      } else if (e.key === "f") {
        settings.view = "forum";
        saveSettings(settings);
        applyView(settings);
        bar.syncToggles();
      } else if (e.key === "g") {
        settings.view = "gallery";
        saveSettings(settings);
        applyView(settings);
        updateOpOnlyVisibility();
        bar.syncToggles();
      } else if (e.key === "d") {
        settings.declutter = !settings.declutter;
        saveSettings(settings);
        applyDeclutter(settings);
        bar.syncToggles();
      } else if (e.key === "o") {
        bar.toggleOpOnly();
      } else if (e.key === "q") {
        settings.hideQuotedImages = !settings.hideQuotedImages;
        saveSettings(settings);
        bar.syncToggles();
        requestReparse();
      } else if (e.key === "p") {
        if (settings.view !== "gallery" && parsed.previousUrl) location.href = parsed.previousUrl;
      } else if (e.key === "n") {
        if (settings.view !== "gallery" && parsed.nextUrl) location.href = parsed.nextUrl;
      }
    });

    applyView(settings);
    updateOpOnlyVisibility();

    // Start watching for dynamically loaded images.
    setupMutationObserver();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  initReal();
})();
