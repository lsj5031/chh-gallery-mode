// ==UserScript==
// @name         CHH Gallery Mode
// @namespace    https://github.com/lsj5031/chh-gallery-mode
// @version      0.1.0
// @description  Responsive gallery + accessible lightbox for Chiphell (Discuz X3.5) photo threads. Only shows user-uploaded attachments (or opted-in external images); excludes avatars, smilies, quoted images, and signatures. Keyboard shortcuts, help modal, declutter, OP-only filter, auto-load.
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
 * Inspected thread: https://www.chiphell.com/forum.php?mod=viewthread&tid=2852600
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
 *       <a href="forum.php?mod=attachment&aid=MTIzNDU2fGF0dGFjaG1lbnR8MTI4NDAwMHww&nothumb=yes" target="_blank">
 *         <img id="aimg_987654" file="data/attachment/forum/202607/28/abc123.jpg"
 *              src="data/attachment/forum/202607/28/abc123.jpg.thumb.jpg"
 *              border="0" />
 *       </a>
 *     </ignore_js_op>
 *     ...
 *     <div class="quote"><blockquote>quoted text</blockquote></div>  ← skip
 *   </td>
 *
 * CONTENT IMAGES (what we want):
 *   1. Attachment images: <img id="aimg_*" file="data/attachment/forum/...">
 *      - `file` carries the full-size URL (preferred).
 *      - `src`  is the thumbnail (data/attachment/.../foo.jpg.thumb.jpg).
 *      - Enclosing anchor (forum.php?mod=attachment&...&nothumb=yes) confirms full-URL.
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
/* eslint-disable no-var */
(function () {
  "use strict";
  // ---------------------------------------------------------------------------
  // 0. Demo-mode hook so the script can be exercised on a local preview page.
  // ---------------------------------------------------------------------------
  var DEMO_FLAG = "__CHH_GALLERY_DEMO__";
  var hostIsChh = /(?:^|\.)chiphell\.com$/i.test(location.hostname);
  var isDemo = !!window[DEMO_FLAG];
  if (!hostIsChh && !isDemo) return;

  // ---------------------------------------------------------------------------
  // 1. Constants
  // ---------------------------------------------------------------------------
  var NS = "chhg"; // namespace prefix for all generated ids/classes/props
  var LOG_PREFIX = "[CHH Gallery]";
  var STORAGE_KEY = "chhg.settings.v2";
  var UFILES_MARKER = "/data/attachment/forum/";
  var AVATAR_MARKER = "/data/attachment/avatar/";
  var UCDATA_MARKER = "/uc_server/data/avatar/";
  var SMILEY_MARKER = "/static/image/smiley/";
  var COMMON_ICON_MARKER = "/static/image/common/";
  var TEMPLATE_MARKER = "/template/";
  var ATTACH_HREF_TOKEN = "mod=attachment";
  var DEBUG = false;
  var AUTO_PAGE_LIMIT = 10;
  var PATHNAME_REWRITE_RE = /^thread-(\d+)(?:-\d+-\d+)?\.html$/;
  var PATHNAME_LEGACY_RE = /^forum\.php$/;
  var QUERY_REWRITE_RE = /(^|[?;&])mod=viewthread(&|$)/;
  var QUERY_TID_RE = /(^|[?;&])tid=(\d+)/;
  var QUERY_PAGE_RE = /(^|[?;&])page=(\d+)/;

  // ---------------------------------------------------------------------------
  // 2. Diagnostics
  // ---------------------------------------------------------------------------
  function warn() {
    try {
      var args = Array.prototype.slice.call(arguments);
      args.unshift(LOG_PREFIX);
      console.warn.apply(console, args);
    } catch (e) {
      /* ignore */
    }
  }
  function info() {
    if (!DEBUG) return;
    try {
      var args = Array.prototype.slice.call(arguments);
      args.unshift(LOG_PREFIX);
      console.info.apply(console, args);
    } catch (e) {
      /* ignore */
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Settings (versioned localStorage, fail-open)
  // ---------------------------------------------------------------------------
  var DEFAULT_SETTINGS = {
    view: "forum", // "forum" | "gallery"
    declutter: true,
    autoLoadNextPage: false,
    includeExternalImages: true,
    opOnly: false,
    hideQuotedImages: true,
  };
  function loadSettings() {
    var settings = Object.assign({}, DEFAULT_SETTINGS);
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return settings;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        Object.keys(DEFAULT_SETTINGS).forEach(function (key) {
          if (Object.prototype.hasOwnProperty.call(parsed, key)) {
            var v = parsed[key];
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
      var u = new URL(value, base || location.href);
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
      var parsed = new URL(url, location.href);
      var path = parsed.pathname;
      if (path.indexOf("..") !== -1 || path.indexOf("//") !== -1) return false;
      // Native attachment (same origin or data/attachment/forum/.../cdn host).
      if (path.indexOf(UFILES_MARKER) === 0) return true;
      // Chiphell CDN: static.chiphell.com/forum/... serves full-size attachments.
      if (parsed.hostname === "static.chiphell.com" && path.indexOf("/forum/") === 0) return true;
      // Chiphell CDN mirror under the same path is treated identically.
      return parsed.pathname === "/data/attachment/forum/" ||
        parsed.pathname === "/forum.php";
    } catch (e) {
      return false;
    }
  }
  function isChromeImageUrl(url) {
    if (!url) return false;
    var path = toAbsolutePathname(url);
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
    var u;
    try {
      u = new URL(url, base || location.href);
    } catch (e) {
      return null;
    }
    var m1 = u.pathname.match(PATHNAME_REWRITE_RE);
    if (m1) return m1[1];
    var m2 = u.search.match(QUERY_TID_RE);
    if (m2) return m2[2];
    return null;
  }
  function parseThreadPageUrl(url, tid, base) {
    try {
      var u = new URL(url, base || location.href);
      var match;
      if ((match = u.pathname.match(PATHNAME_REWRITE_RE))) {
        // thread-{tid}-{page}-{ver}.html (Discuz rewrite)
        var page = parseInt(match[2] || "1", 10);
        return {
          url: u.href,
          pageNumber: isNaN(page) ? 1 : page,
          index: 0,
          finalPage: u.pathname,
        };
      }
      if (u.pathname.match(PATHNAME_LEGACY_RE) && u.search.match(QUERY_REWRITE_RE)) {
        var pm = u.search.match(QUERY_PAGE_RE);
        var p = pm ? parseInt(pm[2], 10) : 1;
        // Verify `tid` matches.
        var tc = u.search.match(QUERY_TID_RE);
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
  var EXIF_LINE_RE =
    /(?:\b(?:Camera|Lens|Model|焦距|镜头|光圈|快门|ISO|感光度|白平衡|机身|光圈值|快门速度|拍摄日期|Resolution|Date|Expo(?:sure)?)\b[^\n\r]{0,160})/i;
  function extractExif(captionText) {
    if (!captionText) return "";
    var m = captionText.match(EXIF_LINE_RE);
    if (!m) return "";
    var s = m[0].trim();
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
    var root = doc.body || doc;
    var postEls = root.querySelectorAll('div[id^="post_"]');
    var seen = new Set();
    var out = [];
    for (var i = 0; i < postEls.length; i++) {
      var el = postEls[i];
      if (seen.has(el)) continue;
      seen.add(el);
      var idMatch = (el.id || "").match(/^post_(\d+)$/);
      if (!idMatch) continue;
      out.push({ postEl: el, postId: idMatch[1] });
    }
    return out;
  }
  function findMessageBody(postEl) {
    return (
      postEl.querySelector('[id^="postmessage_"]') ||
      postEl.querySelector("td.t_msg") ||
      postEl.querySelector(".t_fsz") ||
      postEl.querySelector("[id^='postmessage_']")
    );
  }
  function findAuthorName(postEl) {
    var matches = postEl.querySelectorAll(".authi");
    if (matches && matches.length) {
      for (var i = 0; i < matches.length; i++) {
        var a = matches[i].querySelector("a.xw1");
        if (a && normalizeWhitespace(a.textContent)) return a;
      }
    }
    // Discuz rarely falls back, but support legacy "楼主" markup.
    var poster = postEl.querySelector('[class*="poster"] a, .firstpost a.xw1');
    if (poster) return poster;
    return null;
  }
  // Accepts "2026-7-28 20:36" / "2026-7-28  20:36" / "发表于 2026-7-28 20:36"
  var TS_RE = /(\d{4}[-\/]\d{1,2}[-\/]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)/;
  function parseTimestamp(postEl) {
    var em = postEl.querySelector('[id^="authorposton_"]');
    if (em) {
      var m = normalizeWhitespace(em.textContent).match(TS_RE);
      if (m) return m[1].replace(/\//g, "-");
    }
    // Fallback: search post element descendants for any timestamp-looking span.
    var nodes = postEl.querySelectorAll("em, span, td, font");
    for (var i = 0; i < nodes.length; i++) {
      var m2 = normalizeWhitespace(nodes[i].textContent).match(TS_RE);
      if (m2) return m2[1].replace(/\//g, "-");
    }
    return "";
  }
  function sanitizeHtmlString(html) {
    var div = document.createElement("div");
    div.innerHTML = html;
    div.querySelectorAll("script, style, iframe, object, embed, form").forEach(function (el) {
      el.remove();
    });
    div.querySelectorAll("*").forEach(function (el) {
      var attrs = el.attributes;
      for (var i = attrs.length - 1; i >= 0; i--) {
        var name = attrs[i].name;
        var value = attrs[i].value;
        if (/^on/i.test(name)) el.removeAttribute(name);
        else if ((name === "href" || name === "src") && /^\s*javascript:/i.test(value)) {
          el.removeAttribute(name);
        }
      }
    });
    return div.innerHTML;
  }
  function parseContentExtras(messageBody) {
    if (!messageBody) return { captionText: "", htmlContent: "", exifText: "" };
    var clone = messageBody.cloneNode(true);
    // Remove image nodes BEFORE we capture caption text — image attrs are
    // noisy and not informative in a caption.
    clone.querySelectorAll("img").forEach(function (img) {
      img.remove();
    });
    // Remove signature dividers and post-edit footers.
    clone.querySelectorAll(
      ".sign, .signature, .posthumans, .pst, .manage, .modact .cl, [class*='sign_']"
    ).forEach(function (el) {
      el.remove();
    });
    // Edit reason fields such as "编辑 by shiori_2003" can confuse captions.
    clone.querySelectorAll(".editinfo, .edited, .editreason").forEach(function (el) {
      el.remove();
    });
    var captionSource = clone.textContent;
    var captionText = normalizeWhitespace(captionSource);
    // Quote and signature removal sanitization may have left nothing meaningful.
    var htmlContent = sanitizeHtmlString(messageBody.innerHTML);
    var exifText = extractExif(captionText);
    return { captionText: captionText, htmlContent: htmlContent, exifText: exifText };
  }
  function imgIsInExcludeZone(img) {
    if (img.closest(".quote")) return true;
    if (img.closest("blockquote")) return true;
    if (img.closest(".sign, .signature")) return true;
    if (img.closest("[class*='post-sign']")) return true;
    if (img.closest(".pl .quote")) return true;
    return false;
  }
  function resolveImage(img, postId, index, pageUrl, includeExternal) {
    var rawSrc = img.getAttribute("data-src") || img.getAttribute("src") || "";
    var src = resolveUrl(rawSrc, pageUrl);
    if (!src) return null;
    // First line of defense: known chrome URL paths.
    if (isChromeImageUrl(src)) return null;
    var anchor = img.closest("a");
    var fullUrl = src;
    var attachmentHref = null;
    if (anchor) {
      var href = anchor.getAttribute("href") || "";
      if (isForumAttachmentLink(href) || /\.jpe?g|\.png|\.gif|\.webp|\.bmp/i.test(href)) {
        var resolvedHref = resolveUrl(href, pageUrl);
        if (resolvedHref) attachmentHref = resolvedHref;
      }
    }
    if (img.id && img.id.indexOf("aimg_") === 0) {
      // Discuz attach image: prefer the file= attribute as the full-URL.
      var fileAttr = img.getAttribute("file");
      if (fileAttr) {
        var resolvedFile = resolveUrl(fileAttr, pageUrl);
        if (resolvedFile) fullUrl = resolvedFile;
      }
    } else if (isContentImageUrl(src)) {
      fullUrl = src;
    } else if (attachmentHref) {
      fullUrl = attachmentHref;
    }
    var w = parseInt(img.getAttribute("width"), 10);
    var h = parseInt(img.getAttribute("height"), 10);
    if (w && h && w <= 32 && h <= 32) return null;
    if (imgIsInExcludeZone(img)) return null;
    var isLocalAttach =
      isContentImageUrl(src) ||
      isContentImageUrl(fullUrl) ||
      !!attachmentHref ||
      (img.id && img.id.indexOf("aimg_") === 0);
    if (!isLocalAttach && !includeExternal) return null;
    var thumb = src;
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
  function parsePost(entry, pageUrl, fallbackIndex, includeExternal) {
    var postEl = entry.postEl;
    var postId = entry.postId;
    var body = findMessageBody(postEl);
    var posterEl = findAuthorName(postEl);
    var authorName = posterEl ? normalizeWhitespace(posterEl.textContent) || "Unknown" : "Unknown";
    var authorUrl = posterEl && posterEl.tagName === "A" ? resolveUrl(posterEl.getAttribute("href"), pageUrl) : null;
    var tsText = parseTimestamp(postEl);
    var extras = parseContentExtras(body);
    var stableId = postId || pageUrl + "#idx" + fallbackIndex;
    var images = [];
    if (body) {
      var imgs = body.querySelectorAll("img");
      for (var i = 0; i < imgs.length; i++) {
        var ti = resolveImage(imgs[i], postId, i, pageUrl, includeExternal);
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
      pageNumber: parsePageNumberFromUrl(pageUrl),
    };
  }
  function parsePageNumberFromUrl(url) {
    var parsed = parseThreadPageUrl(url, threadIdFromUrl(url));
    if (parsed) return parsed.pageNumber;
    return 1;
  }
  /**
   * Parse pagination. Two modes:
   *  - Default: presence of <div class="pg"> with mixed <strong>/<a>.
   *  - Fallback: a known list of pages inferred from a non-empty "next" link.
   */
  function parsePagination(doc, pageUrl) {
    var result = {
      pageNumber: 1,
      previousUrl: null,
      nextUrl: null,
      lastPageNumber: 1,
    };
    var tid = threadIdFromUrl(pageUrl);
    var pgRoot = doc.querySelector("div.pg");
    if (!pgRoot) {
      // Fall back to known-current from URL.
      var pp = parsePageNumberFromUrl(pageUrl);
      result.pageNumber = pp;
      result.lastPageNumber = pp;
      return result;
    }
    var currentEl = pgRoot.querySelector("strong");
    if (currentEl) {
      var n = parseInt(normalizeWhitespace(currentEl.textContent), 10);
      if (!isNaN(n)) result.pageNumber = n;
    }
    var pgCount = pgRoot.querySelector("em");
    if (pgCount) {
      var total = parseInt(normalizeWhitespace(pgCount.textContent), 10);
      if (!isNaN(total)) result.lastPageNumber = total;
    }
    var anchors = pgRoot.querySelectorAll("a");
    var numbered = [];
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var href = a.getAttribute("href") || "";
      var text = normalizeWhitespace(a.textContent);
      var parsedLink = tid ? parseThreadPageUrl(href, tid) : null;
      if (parsedLink && /^\d+$/.test(text)) {
        numbered.push({ pageNumber: parsedLink.pageNumber, url: parsedLink.url });
      }
      var np = a.querySelector("span, img");
      var nextish = np && /\u4e0b\u4e00\u9875/.test(np.textContent || np.alt || "");
      if (nextish || text === "\u00bb" || text === "\u203a" || text === "next") {
        if (parsedLink && !result.nextUrl) result.nextUrl = parsedLink.url;
      }
    }
    var cur = result.pageNumber;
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
   */
  function parsePage(doc, pageUrl, includeExternalImages) {
    var entries = findPostContainers(doc);
    var pagination = parsePagination(doc, pageUrl);
    var posts = [];
    for (var i = 0; i < entries.length; i++) {
      var post = parsePost(entries[i], pageUrl, i, includeExternalImages);
      if (post && post.images.length) posts.push(post);
    }
    info(
      "Parsed",
      posts.length,
      "posts with images,",
      posts.reduce(function (a, p) { return a + p.images.length; }, 0),
      "total images."
    );
    return {
      url: pageUrl,
      pageNumber: pagination.pageNumber,
      posts: posts,
      previousUrl: pagination.previousUrl,
      nextUrl: pagination.nextUrl,
      lastPageNumber: pagination.lastPageNumber,
    };
  }

  // ---------------------------------------------------------------------------
  // 7. Styles (namespaced, reversible)
  // ---------------------------------------------------------------------------
  function styleText() {
    return [
      /* ---- Chiphell-matching light theme ---- */
      /* control bar */
      "." + NS + "-bar{position:sticky;top:0;z-index:2147483000;display:flex;flex-wrap:wrap;",
      "gap:8px;align-items:center;padding:8px 12px;",
      "background:#f3f3f3;color:#444;border-bottom:1px solid #ddd;",
      "font:13px/1.4 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;}",
      "." + NS + "-bar *{box-sizing:border-box;}",
      "." + NS + "-seg{display:inline-flex;border:1px solid #ccc;border-radius:4px;overflow:hidden;}",
      "." + NS + "-seg button{background:#fff;color:#666;border:0;padding:5px 12px;",
      "cursor:pointer;font:inherit;transition:background .15s,color .15s;}",
      "." + NS + "-seg button+button{border-left:1px solid #ccc;}",
      "." + NS + "-seg button:hover{background:#e8e8e8;}",
      "." + NS + "-seg button[aria-pressed=\"true\"]{background:#a90000;color:#fff;font-weight:bold;}",
      "." + NS + "-btn{background:#fff;color:#666;border:1px solid #ccc;border-radius:4px;",
      "padding:5px 10px;cursor:pointer;font:inherit;text-decoration:none;display:inline-block;",
      "transition:background .15s,color .15s;}",
      "." + NS + "-btn[aria-pressed=\"true\"]{background:#a90000;color:#fff;font-weight:bold;}",
      "." + NS + "-btn:disabled{opacity:.4;cursor:default;}",
      "." + NS + "-bar a." + NS + "-btn:hover,." + NS + "-bar button:hover:not(:disabled){background:#e8e8e8;}",
      "." + NS + "-bar :focus-visible{outline:2px solid #a90000;outline-offset:2px;}",
      "." + NS + "-pageinfo{opacity:.8;}",
      "." + NS + "-jump{width:60px;padding:4px;border:1px solid #848484;border-radius:2px;",
      "background:#fff;color:#444;font:inherit;}",
      "." + NS + "-spacer{flex:1 1 auto;}",
      "." + NS + "-note{opacity:.65;font-size:12px;}",
      "." + NS + "-load-status{flex:1 1 100%;min-height:1.4em;color:#666;}",
      "." + NS + "-summary{padding:8px 16px;background:#f3f3f3;color:#444;",
      "font:13px/1.5 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;",
      "border-bottom:1px solid #ddd;display:flex;gap:16px;flex-wrap:wrap;}",
      "." + NS + "-summary strong{color:#a90000;font-weight:bold;}",
      "@media (max-width:700px){." + NS + "-bar{align-items:stretch;}",
      "." + NS + "-spacer{display:none;}.", NS + "-pageinfo{flex:1 1 100%;}",
      "." + NS + "-seg,." + NS + "-seg button,." + NS + "-btn{min-height:40px;}",
      "." + NS + "-jump{width:72px;min-height:40px;}",
      "." + NS + "-grid{column-count:2;}",
      "." + NS + "-bar button,." + NS + "-bar a." + NS + "-btn{font-size:13px;}",
      "label." + NS + "-btn{user-select:none;}}",
      "@media (min-width:701px) and (max-width:1100px){." + NS + "-grid{column-count:3;}}",
      /* view switching (reversible) */
      "html." + NS + "-view-gallery .chhg-native-hidden{display:none !important;}",
      "." + NS + "-gallery-root{display:none;}",
      "html." + NS + "-view-gallery ." + NS + "-gallery-root{display:block;}",
      /* gallery grid */
      "." + NS + "-grid{padding:16px;background:#f8f8f8;",
      "column-count:4;column-gap:16px;}",
      "." + NS + "-card{display:inline-block;width:100%;vertical-align:top;",
      "background:#fff;border:1px solid #e0e0e0;border-radius:6px;overflow:hidden;",
      "color:#444;font:13px/1.4 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;",
      "margin-bottom:16px;page-break-inside:avoid;break-inside:avoid;",
      "transition:box-shadow .2s;}",
      "." + NS + "-card:hover{box-shadow:0 2px 12px rgba(0,0,0,.1);}",
      "." + NS + "-thumbwrap{position:relative;background:#f0f0f0;line-height:0;}",
      "." + NS + "-thumb{display:block;width:100%;height:auto;object-fit:contain;background:#f0f0f0;}",
      "." + NS + "-thumb." + NS + "-broken{min-height:120px;}",
      "." + NS + "-broken-label{position:absolute;inset:0;display:none;align-items:center;",
      "justify-content:center;color:#999;font-size:12px;text-align:center;padding:8px;}",
      "." + NS + "-thumb." + NS + "-broken + ." + NS + "-broken-label{display:flex;}",
      "." + NS + "-meta{padding:8px 10px;display:flex;flex-direction:column;gap:4px;}",
      "." + NS + "-author{font-weight:bold;color:#cc0000;}",
      "." + NS + "-ts{font-size:11px;color:#999;}",
      "." + NS + "-exif{font-size:11px;color:#888;",
      "white-space:pre-wrap;overflow-wrap:anywhere;}",
      "." + NS + "-cardlinks{margin-top:auto;padding:8px 10px;display:flex;gap:12px;",
      "border-top:1px solid #eee;}",
      "." + NS + "-cardlinks a{color:#a90000;text-decoration:none;font-size:12px;}",
      "." + NS + "-cardlinks a:hover{text-decoration:underline;color:#cc0000;}",
      "." + NS + "-empty{padding:32px 16px;color:#999;background:#f8f8f8;text-align:center;}",
      /* declutter (reversible) */
      "html." + NS + "-declutter ." + NS + "-declutter-hidden{display:none !important;}",
      /* thumb trigger */
      "." + NS + "-thumbbtn{display:block;width:100%;padding:0;margin:0;border:0;",
      "background:#f0f0f0;cursor:zoom-in;line-height:0;}",
      "." + NS + "-thumbbtn:focus-visible{outline:2px solid #a90000;outline-offset:-2px;}",
      /* lightbox dialog — dark backdrop for immersive image viewing */
      "dialog." + NS + "-lightbox{padding:0;border:0;background:transparent;",
      "max-width:100vw;max-height:100vh;width:100vw;height:100vh;color:#eee;",
      "font:13px/1.45 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;overflow:hidden;}",
      "dialog." + NS + "-lightbox::backdrop{background:rgba(0,0,0,.85);}",
      "dialog." + NS + "-lightbox:not([open]){display:none;}",
      "." + NS + "-lb-body{position:fixed;inset:0;display:flex;flex-direction:column;}",
      "." + NS + "-lb-stage{position:relative;flex:1 1 auto;display:flex;align-items:center;",
      "justify-content:center;min-height:0;padding:56px 64px 8px;background:#000;}",
      "." + NS + "-lb-img{max-width:100%;max-height:100%;width:auto;height:auto;",
      "object-fit:contain;background:#000;}",
      "." + NS + "-lb-img." + NS + "-broken{display:none;}",
      "." + NS + "-lb-brokenmsg{display:none;color:#bbb;text-align:center;}",
      "." + NS + "-lb-stage." + NS + "-broken ." + NS + "-lb-brokenmsg{display:block;}",
      "." + NS + "-lb-spin{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);",
      "width:36px;height:36px;border-radius:50%;border:3px solid #555;border-top-color:#a90000;",
      "animation:" + NS + "-spin 1s linear infinite;}",
      "." + NS + "-lb-stage." + NS + "-loaded ." + NS + "-lb-spin,",
      "." + NS + "-lb-stage." + NS + "-broken ." + NS + "-lb-spin{display:none;}",
      "@keyframes " + NS + "-spin{to{transform:translate(-50%,-50%) rotate(360deg);}}",
      /* lightbox controls */
      "." + NS + "-lb-btn{position:absolute;z-index:2;background:rgba(0,0,0,.5);color:#fff;",
      "border:1px solid rgba(255,255,255,.2);border-radius:6px;cursor:pointer;",
      "font:inherit;line-height:1;padding:0;display:flex;align-items:center;justify-content:center;}",
      "." + NS + "-lb-btn:hover:not(:disabled){background:rgba(0,0,0,.75);}",
      "." + NS + "-lb-btn:disabled{opacity:.3;cursor:default;}",
      "." + NS + "-lb-btn:focus-visible{outline:2px solid #a90000;outline-offset:2px;}",
      "." + NS + "-lb-close{top:10px;right:12px;width:40px;height:40px;font-size:22px;}",
      "." + NS + "-lb-info-toggle{top:10px;right:60px;width:40px;height:40px;font-size:16px;}",
      "." + NS + "-lb-nav{top:50%;transform:translateY(-50%);width:48px;height:64px;font-size:28px;}",
      "." + NS + "-lb-prev{left:10px;}",
      "." + NS + "-lb-next{right:10px;}",
      "." + NS + "-lb-counter{position:absolute;top:16px;left:16px;z-index:2;",
      "background:rgba(0,0,0,.5);padding:4px 10px;border-radius:12px;font-size:12px;}",
      /* lightbox info panel */
      "." + NS + "-lb-info{flex:0 0 auto;max-height:32vh;overflow:auto;",
      "background:rgba(16,16,16,.94);border-top:1px solid #333;padding:10px 16px 14px;",
      "display:flex;flex-direction:column;gap:6px;}",
      "." + NS + "-lb-info.-hidden{display:none;}",
      "." + NS + "-lb-info ." + NS + "-author{font-weight:bold;color:#e85555;font-size:14px;}",
      "." + NS + "-lb-info ." + NS + "-ts{font-size:11px;color:#888;}",
      "." + NS + "-lb-cap{color:#ccc;white-space:pre-wrap;overflow-wrap:anywhere;}",
      "." + NS + "-lb-exif{color:#999;font:11px/1.5 ui-monospace,Menlo,Consolas,monospace;",
      "white-space:pre-wrap;overflow-wrap:anywhere;}",
      "." + NS + "-lb-links{display:flex;gap:16px;flex-wrap:wrap;margin-top:2px;}",
      "." + NS + "-lb-links a{color:#e06060;text-decoration:none;font-size:12px;}",
      "." + NS + "-lb-links a:hover{text-decoration:underline;}",
      /* source post modal */
      "dialog." + NS + "-post-modal{padding:20px;border:1px solid #ddd;border-radius:8px;",
      "background:#fff;color:#444;max-width:820px;width:90vw;max-height:90vh;overflow:auto;",
      "font:13px/1.45 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;overscroll-behavior:none;}",
      "dialog." + NS + "-post-modal::backdrop{background:rgba(0,0,0,.5);}",
      "dialog." + NS + "-post-modal:not([open]){display:none;}",
      "." + NS + "-post-close{position:absolute;top:10px;right:10px;width:32px;height:32px;",
      "font-size:18px;background:#f3f3f3;color:#444;border:1px solid #ccc;border-radius:4px;cursor:pointer;",
      "display:flex;align-items:center;justify-content:center;z-index:2;}",
      "." + NS + "-post-close:hover{background:#e8e8e8;}",
      "." + NS + "-post-close:focus-visible{outline:2px solid #a90000;}",
      "." + NS + "-post-header{margin-bottom:16px;padding-right:32px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;}",
      "." + NS + "-post-header ." + NS + "-author{font-size:15px;font-weight:bold;color:#cc0000;}",
      "." + NS + "-post-header ." + NS + "-ts{font-size:12px;color:#999;}",
      "." + NS + "-post-content{line-height:1.5;overflow-wrap:anywhere;}",
      "." + NS + "-post-content img{max-width:100%;height:auto;object-fit:contain;}",
      "." + NS + "-post-content a{color:#a90000;}",
      /* help modal */
      "dialog." + NS + "-help{padding:20px;border:1px solid #ddd;border-radius:8px;",
      "background:#fff;color:#444;max-width:600px;width:90vw;max-height:90vh;overflow:auto;",
      "font:13px/1.5 微软雅黑,Tahoma,\"Microsoft YaHei\",Simsun,sans-serif;}",
      "dialog." + NS + "-help::backdrop{background:rgba(0,0,0,.5);}",
      "dialog." + NS + "-help:not([open]){display:none;}",
      "." + NS + "-help-title{margin:0 0 12px;padding-right:32px;font-size:18px;color:#cc0000;}",
      "." + NS + "-help-close{position:absolute;top:10px;right:10px;width:32px;height:32px;font-size:18px;",
      "background:#f3f3f3;color:#444;border:1px solid #ccc;border-radius:4px;cursor:pointer;",
      "display:flex;align-items:center;justify-content:center;z-index:2;}",
      "." + NS + "-help-close:hover{background:#e8e8e8;}",
      "." + NS + "-help-close:focus-visible{outline:2px solid #a90000;}",
      "." + NS + "-help-section{margin:0 0 16px;}",
      "." + NS + "-help-section h3{margin:0 0 6px;font-size:14px;color:#cc0000;}",
      "." + NS + "-help-list{margin:0;padding:0;list-style:none;display:grid;",
      "grid-template-columns:max-content 1fr;gap:4px 16px;}",
      "." + NS + "-help-list dt{font-family:ui-monospace,Menlo,Consolas,monospace;",
      "color:#a90000;white-space:nowrap;}",
      "." + NS + "-help-list dd{margin:0;color:#666;}",
      "." + NS + "-help-note{margin:8px 0 0;color:#999;font-size:12px;}",
      "." + NS + "-noscroll{overflow:hidden !important;}",
      "@media (prefers-reduced-motion: reduce){",
      "." + NS + "-lb-spin{animation:none;}",
      "." + NS + "-card:hover{box-shadow:none;}",
      "." + NS + "-thumbbtn{cursor:pointer;}}",
    ].join("");
  }
  function injectStyles() {
    if (document.getElementById(NS + "-style")) return;
    var style = document.createElement("style");
    style.id = NS + "-style";
    style.textContent = styleText();
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // 8. Gallery renderer
  // ---------------------------------------------------------------------------
  function el(tag, cls, attrs) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, attrs[k]);
      });
    }
    return node;
  }
  function toGalleryItems(parsedPage) {
    var items = [];
    parsedPage.posts.forEach(function (post) {
      post.images.forEach(function (image) {
        items.push({ image: image, post: post });
      });
    });
    return items;
  }
  function buildCard(item, index, onOpen, onOpenPost) {
    var post = item.post;
    var image = item.image;
    var card = el("div", NS + "-card");
    var thumbWrap = el("div", NS + "-thumbwrap");
    var trigger = el("button", NS + "-thumbbtn", {
      type: "button",
      "aria-label": "View image " + (index + 1) + " by " + post.author,
    });
    if (typeof onOpen === "function") {
      trigger.addEventListener("click", function () { onOpen(index, trigger); });
    }
    var img = el("img", NS + "-thumb");
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = image.alt || (post.author + " \u7167\u7247");
    if (image.width && image.height) {
      img.width = image.width;
      img.height = image.height;
    }
    img.src = image.fullUrl || image.thumbnailUrl;
    img.addEventListener("error", function () { img.classList.add(NS + "-broken"); });
    var broken = el("div", NS + "-broken-label");
    broken.textContent = "\u56fe\u7247\u52a0\u8f7d\u5931\u8d25";
    trigger.appendChild(img);
    trigger.appendChild(broken);
    thumbWrap.appendChild(trigger);
    card.appendChild(thumbWrap);

    var meta = el("div", NS + "-meta");
    var author = el("div", NS + "-author");
    author.textContent = post.author;
    meta.appendChild(author);
    if (post.timestampText) {
      var ts = el("div", NS + "-ts");
      ts.textContent = post.timestampText;
      meta.appendChild(ts);
    }
    if (post.exifText) {
      var exif = el("div", NS + "-exif");
      exif.textContent = post.exifText;
      meta.appendChild(exif);
    }
    card.appendChild(meta);

    var links = el("div", NS + "-cardlinks");
    var postLink = el("a");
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
    var fullLink = el("a");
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
    var empty = el("div", NS + "-empty");
    empty.textContent = "\u672c\u9875\u672a\u53d1\u73b0\u53ef\u4ee5\u6d4f\u89c8\u7684\u56fe\u7247\u3002\u5207\u6362\u56de\u539f\u59cb\u8bba\u575b\u67e5\u770b\u3002";
    empty.style.display = items.length ? "none" : "";
    root.appendChild(empty);
    var grid = el("div", NS + "-grid");
    root.appendChild(grid);
    var live = items.slice();
    items.length = 0;
    function append(newItems) {
      var start = items.length;
      var frag = document.createDocumentFragment();
      newItems.forEach(function (it, offset) {
        frag.appendChild(buildCard(it, start + offset, onOpen, onOpenPost));
      });
      Array.prototype.push.apply(items, newItems);
      grid.appendChild(frag);
      empty.style.display = items.length ? "none" : "";
    }
    append(live);
    return { grid: grid, append: append };
  }

  // ---------------------------------------------------------------------------
  // 9. Lightbox controller
  // ---------------------------------------------------------------------------
  var FOCUSABLE =
    "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled])," +
    " textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"])";
  function createLightbox(items, onOpenPost) {
    var dialog, stage, imgEl, counterEl, prevBtn, nextBtn, closeBtn, infoToggleBtn,
      authorEl, tsEl, exifEl, capEl, postLink, origLink, infoEl;
    var current = -1;
    var lastFocused = null;
    var infoVisible = true;
    var scrollX = 0;
    var scrollY = 0;
    var loadToken = 0;
    function build() {
      dialog = el("dialog", NS + "-lightbox", { "aria-label": "Image viewer" });
      var body = el("div", NS + "-lb-body");
      counterEl = el("div", NS + "-lb-counter", { "aria-hidden": "true" });
      body.appendChild(counterEl);
      closeBtn = el("button", NS + "-lb-btn " + NS + "-lb-close", {
        type: "button",
        "aria-label": "Close image viewer",
      });
      closeBtn.textContent = "\u2715";
      closeBtn.addEventListener("click", close);
      body.appendChild(closeBtn);

      infoToggleBtn = el("button", NS + "-lb-btn " + NS + "-lb-info-toggle", {
        type: "button",
        "aria-label": "Toggle info panel",
      });
      infoToggleBtn.textContent = "\u2139";
      infoToggleBtn.addEventListener("click", toggleInfo);
      body.appendChild(infoToggleBtn);

      stage = el("div", NS + "-lb-stage");
      prevBtn = el("button", NS + "-lb-btn " + NS + "-lb-nav " + NS + "-lb-prev", {
        type: "button",
        "aria-label": "Previous image",
      });
      prevBtn.textContent = "\u2039";
      prevBtn.addEventListener("click", function () { show(current - 1); });
      nextBtn = el("button", NS + "-lb-btn " + NS + "-lb-nav " + NS + "-lb-next", {
        type: "button",
        "aria-label": "Next image",
      });
      nextBtn.textContent = "\u203a";
      nextBtn.addEventListener("click", function () { show(current + 1); });
      var spinner = el("div", NS + "-lb-spin", { "aria-hidden": "true" });
      imgEl = document.createElement("img");
      imgEl.className = NS + "-lb-img";
      imgEl.decoding = "async";
      var brokenMsg = el("div", NS + "-lb-brokenmsg");
      brokenMsg.textContent = "\u672c\u56fe\u52a0\u8f7d\u5931\u8d25\u3002\u53ef\u70b9\u51fb\u300c\u539f\u56fe\u300d\u6253\u5f00\u6216\u4f7f\u7528\u7bad\u5934\u7ee7\u7eed\u67e5\u770b\u3002";
      stage.appendChild(prevBtn);
      stage.appendChild(spinner);
      stage.appendChild(imgEl);
      stage.appendChild(brokenMsg);
      stage.appendChild(nextBtn);
      body.appendChild(stage);

      infoEl = el("div", NS + "-lb-info", { "aria-live": "polite", "aria-atomic": "true" });
      authorEl = el("div", NS + "-author");
      tsEl = el("div", NS + "-ts");
      exifEl = el("div", NS + "-lb-exif");
      capEl = el("div", NS + "-lb-cap");
      var links = el("div", NS + "-lb-links");
      postLink = el("a");
      postLink.textContent = "\u6e90\u5e16\u5b50";
      postLink.href = "#";
      if (typeof onOpenPost === "function") {
        postLink.addEventListener("click", function (e) {
          if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          if (items[current]) onOpenPost(items[current].post);
        });
      }
      origLink = el("a");
      origLink.textContent = "\u539f\u56fe";
      origLink.target = "_blank";
      origLink.rel = "noopener";
      links.appendChild(postLink);
      links.appendChild(origLink);
      infoEl.appendChild(authorEl);
      infoEl.appendChild(tsEl);
      infoEl.appendChild(exifEl);
      infoEl.appendChild(capEl);
      infoEl.appendChild(links);
      body.appendChild(infoEl);
      dialog.appendChild(body);
      dialog.addEventListener("keydown", onKeydown);
      dialog.addEventListener("cancel", function (e) { e.preventDefault(); close(); });
      dialog.addEventListener("click", function (e) { if (e.target === dialog) close(); });
      document.body.appendChild(dialog);
    }
    function preload(index) {
      if (index < 0 || index >= items.length) return;
      var it = items[index];
      var url = (it.image && (it.image.fullUrl || it.image.thumbnailUrl)) || "";
      if (!url) return;
      var pre = new Image();
      pre.decoding = "async";
      pre.src = url;
    }
    function show(index) {
      if (index < 0 || index >= items.length) return;
      current = index;
      var item = items[index];
      var image = item.image;
      var post = item.post;
      var token = ++loadToken;
      stage.classList.remove(NS + "-loaded", NS + "-broken");
      var nextImg = document.createElement("img");
      nextImg.className = NS + "-lb-img";
      nextImg.decoding = "async";
      nextImg.alt = image.alt || (post.author + " photo");
      var fullUrl = image.fullUrl || image.thumbnailUrl;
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
      if (post.timestampText) { tsEl.textContent = post.timestampText; tsEl.style.display = ""; }
      else { tsEl.style.display = "none"; }
      if (post.exifText) { exifEl.textContent = post.exifText; exifEl.style.display = ""; }
      else { exifEl.style.display = "none"; }
      if (post.captionText) { capEl.textContent = post.captionText; capEl.style.display = ""; }
      else { capEl.style.display = "none"; }
      if (post.postUrl) { postLink.href = post.postUrl; postLink.style.display = ""; }
      else { postLink.style.display = "none"; }
      origLink.href = fullUrl;
      prevBtn.disabled = index <= 0;
      nextBtn.disabled = index >= items.length - 1;
      function preloadNeighbors() {
        if (token !== loadToken) return;
        preload(index + 1); preload(index - 1);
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
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key === "ArrowLeft") { e.preventDefault(); if (current > 0) show(current - 1); return; }
      if (e.key === "ArrowRight") { e.preventDefault(); if (current < items.length - 1) show(current + 1); return; }
      if (e.key === "i" || e.key === "I") { e.preventDefault(); toggleInfo(); return; }
      if (e.key === "Tab") trapTab(e);
    }
    function trapTab(e) {
      var nodes = Array.prototype.filter.call(
        dialog.querySelectorAll(FOCUSABLE),
        function (n) {
          return !n.disabled && n.offsetParent !== null && n.getAttribute("aria-hidden") !== "true";
        });
      if (!nodes.length) return;
      var first = nodes[0];
      var last = nodes[nodes.length - 1];
      var active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !dialog.contains(active)) { e.preventDefault(); last.focus(); }
      } else if (active === last || !dialog.contains(active)) {
        e.preventDefault(); first.focus();
      }
    }
    function toggleInfo() {
      infoVisible = !infoVisible;
      infoEl.classList.toggle("-hidden", !infoVisible);
      infoToggleBtn.setAttribute("aria-pressed", String(infoVisible));
    }
    function lockScroll() {
      scrollX = window.scrollX || window.pageXOffset || document.documentElement.scrollLeft || 0;
      scrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      document.documentElement.classList.add(NS + "-noscroll");
      document.body.classList.add(NS + "-noscroll");
    }
    function unlockScroll() {
      document.documentElement.classList.remove(NS + "-noscroll");
      document.body.classList.remove(NS + "-noscroll");
      window.scrollTo(scrollX, scrollY);
    }
    function refreshItems() {
      var isOpen = dialog && (dialog.open || dialog.hasAttribute("open"));
      if (!isOpen || current < 0) return;
      counterEl.textContent = current + 1 + " / " + items.length;
      prevBtn.disabled = current <= 0;
      nextBtn.disabled = current >= items.length - 1;
      preload(current + 1); preload(current - 1);
    }
    function updateItems(newItems) {
      items.length = 0;
      Array.prototype.push.apply(items, newItems);
      refreshItems();
    }
    function open(index, trigger) {
      if (!items.length || index < 0 || index >= items.length) return;
      if (!dialog) build();
      lastFocused = (trigger && trigger.focus) ? trigger :
        (document.activeElement && document.activeElement.focus) ? document.activeElement : null;
      lockScroll();
      show(index);
      infoVisible = true;
      infoEl.classList.remove("-hidden");
      infoToggleBtn.setAttribute("aria-pressed", "true");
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
      unlockScroll();
      if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
      lastFocused = null;
    }
    return { open: open, close: close, refreshItems: refreshItems, updateItems: updateItems };
  }

  // ---------------------------------------------------------------------------
  // 10. Source-post modal
  // ---------------------------------------------------------------------------
  function createPostModal() {
    var dialog, closeBtn, authorEl, tsEl, exifEl, contentEl;
    var scrollX = 0;
    var scrollY = 0;
    var prevScrollLocked = false;
    var lastFocused = null;
    function build() {
      dialog = el("dialog", NS + "-post-modal", { "aria-label": "Source post" });
      closeBtn = el("button", NS + "-post-close", {
        type: "button",
        "aria-label": "Close post",
      });
      closeBtn.textContent = "\u2715";
      closeBtn.addEventListener("click", close);
      var header = el("div", NS + "-post-header");
      authorEl = el("span", NS + "-author");
      tsEl = el("span", NS + "-ts");
      exifEl = el("span", NS + "-lb-exif");
      header.appendChild(authorEl);
      header.appendChild(document.createTextNode(" \u2022 "));
      header.appendChild(tsEl);
      if (exifEl) header.appendChild(document.createTextNode(" "));
      if (exifEl) header.appendChild(exifEl);
      contentEl = el("div", NS + "-post-content");
      dialog.appendChild(closeBtn);
      dialog.appendChild(header);
      dialog.appendChild(contentEl);
      document.body.appendChild(dialog);
      dialog.addEventListener("click", function (e) { if (e.target === dialog) close(); });
      dialog.addEventListener("cancel", function (e) { e.preventDefault(); close(); });
      dialog.addEventListener("keydown", function (e) { if (e.key === "Tab") trapTab(e); });
    }
    function trapTab(e) {
      var nodes = Array.prototype.filter.call(
        dialog.querySelectorAll(FOCUSABLE),
        function (n) { return !n.disabled && n.offsetParent !== null && n.getAttribute("aria-hidden") !== "true"; });
      if (!nodes.length) return;
      var first = nodes[0];
      var last = nodes[nodes.length - 1];
      var active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !dialog.contains(active)) { e.preventDefault(); last.focus(); }
      } else if (active === last || !dialog.contains(active)) { e.preventDefault(); first.focus(); }
    }
    function close() {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
      if (!document.querySelector("dialog." + NS + "-lightbox[open]")) {
        document.documentElement.classList.remove(NS + "-noscroll");
        document.body.classList.remove(NS + "-noscroll");
        if (!prevScrollLocked) window.scrollTo(scrollX, scrollY);
      }
      if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
      lastFocused = null;
    }
    function open(post) {
      if (!dialog) build();
      lastFocused = (document.activeElement && document.activeElement.focus) ? document.activeElement : null;
      prevScrollLocked = document.documentElement.classList.contains(NS + "-noscroll");
      if (!prevScrollLocked) {
        scrollX = window.scrollX || window.pageXOffset || document.documentElement.scrollLeft || 0;
        scrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
        document.documentElement.classList.add(NS + "-noscroll");
        document.body.classList.add(NS + "-noscroll");
      }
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
      { keys: "?", desc: "\u663e\u793a\u5f53\u524d\u5f53\u524d\u5feb\u6377\u952e\u8bf4\u660e", group: "\u603b\u4f53" },
      { keys: "f", desc: "\u5207\u6362\u56de\u539f\u59cb\u8bba\u575b\u67e5\u770b", group: "\u603b\u4f53" },
      { keys: "g", desc: "\u5207\u6362\u5230\u753b\u5eca\u6a21\u5f0f", group: "\u603b\u4f53" },
      { keys: "d", desc: "\u9690\u85cf\u989d\u5916\u5143\u7d20\uff08\u7b7e\u540d/\u7f51\u4e0a\uff09", group: "\u603b\u4f53" },
      { keys: "a", desc: "\u542f\u7528\u4e0b\u62c9\u52a0\u8f7d\u4e0b\u4e00\u9875", group: "\u603b\u4f53" },
      { keys: "o", desc: "\u53ea\u770b\u697c\u4e3b\u53d1\u7684\u56fe\u7247", group: "\u603b\u4f53" },
      { keys: "q", desc: "\u9690\u85cf\u88ab\u5f15\u7528\u7684\u56fe\u7247", group: "\u603b\u4f53" },
      { keys: "p", desc: "\u4e0a\u4e00\u9875", group: "\u5206\u9875" },
      { keys: "n", desc: "\u4e0b\u4e00\u9875", group: "\u5206\u9875" },
      { keys: "l", desc: "\u52a0\u8f7d\u4e0b\u4e00\u9875\u56fe\u7247\u5230\u753b\u5eca", group: "\u5206\u9875" },
      { keys: "Enter", desc: "\u5728\u9875\u7801\u8f93\u5165\u6846\u6309\u56de\u8f66\u8df3\u8f6c", group: "\u5206\u9875" },
      { keys: "Esc", desc: "\u5173\u95ed\u706f\u7bb1\uff0f\u6e90\u5e16\u5bf9\u8bdd\u6846\uff0f\u8bf4\u660e", group: "\u5bf9\u8bdd\u6846" },
      { keys: "\u2190 / \u2192", desc: "\u4e0a\uff0f\u4e0b\u4e00\u5f20\u56fe", group: "\u5bf9\u8bdd\u6846" },
      { keys: "i", desc: "\u5728\u706f\u7bb1\u4e2d\u9690\u85cf\uff0f\u663e\u793a\u4fe1\u606f\u9762\u677f", group: "\u5bf9\u8bdd\u6846" },
      { keys: "Tab", desc: "\u5728\u5bf9\u8bdd\u6846\u5185\u5faa\u73af\u79fb\u52a8\u7126\u70b9", group: "\u5bf9\u8bdd\u6846" },
    ];
  }
  function createHelpModal() {
    var dialog, closeBtn;
    var lastFocused = null;
    function build() {
      dialog = el("dialog", NS + "-help", { "aria-label": "\u5feb\u6377\u952e\u8bf4\u660e" });
      closeBtn = el("button", NS + "-help-close", {
        type: "button",
        "aria-label": "Close help",
      });
      closeBtn.textContent = "\u2715";
      closeBtn.addEventListener("click", close);
      var title = el("h2", NS + "-help-title");
      title.textContent = "\u5feb\u6377\u952e\u8bf4\u660e";
      var groups = {};
      shortcutList().forEach(function (s) {
        (groups[s.group] = groups[s.group] || []).push(s);
      });
      var body = el("div");
      Object.keys(groups).forEach(function (groupName) {
        var section = el("section", NS + "-help-section");
        var h = el("h3");
        h.textContent = groupName;
        section.appendChild(h);
        var dl = el("dl", NS + "-help-list");
        groups[groupName].forEach(function (s) {
          var dt = el("dt");
          dt.textContent = s.keys;
          var dd = el("dd");
          dd.textContent = s.desc;
          dl.appendChild(dt);
          dl.appendChild(dd);
        });
        section.appendChild(dl);
        body.appendChild(section);
      });
      var note = el("p", NS + "-help-note");
      note.textContent = "\u8bf4\u660e\uff1a\u5feb\u6377\u952e\u4ec5\u5728\u4efb\u4e55\u5bf9\u8bdd\u6846\u672a\u6253\u5f00\u4e14\u7126\u70b9\u4e0d\u5728\u8f93\u5165\u6846\u65f6\u751f\u6548\u3002";
      body.appendChild(note);
      dialog.appendChild(closeBtn);
      dialog.appendChild(title);
      dialog.appendChild(body);
      document.body.appendChild(dialog);
      dialog.addEventListener("click", function (e) { if (e.target === dialog) close(); });
      dialog.addEventListener("cancel", function (e) { e.preventDefault(); close(); });
      dialog.addEventListener("keydown", function (e) {
        if (e.key === "Tab") trapTab(e);
      });
    }
    function trapTab(e) {
      var nodes = Array.prototype.filter.call(
        dialog.querySelectorAll(FOCUSABLE),
        function (n) { return !n.disabled && n.offsetParent !== null && n.getAttribute("aria-hidden") !== "true"; });
      if (!nodes.length) return;
      var first = nodes[0];
      var last = nodes[nodes.length - 1];
      var active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !dialog.contains(active)) { e.preventDefault(); last.focus(); }
      } else if (active === last || !dialog.contains(active)) { e.preventDefault(); first.focus(); }
    }
    function close() {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
      if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
      lastFocused = null;
    }
    function open() {
      if (!dialog) build();
      lastFocused = (document.activeElement && document.activeElement.focus) ? document.activeElement : null;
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
  function applyView(settings, refreshLightbox) {
    var root = document.documentElement;
    if (settings.view === "gallery") root.classList.add(NS + "-view-gallery");
    else root.classList.remove(NS + "-view-gallery");
    if (typeof refreshLightbox === "function") refreshLightbox();
  }
  function applyDeclutter(settings) {
    var root = document.documentElement;
    if (settings.declutter) root.classList.add(NS + "-declutter");
    else root.classList.remove(NS + "-declutter");
  }
  function applyModClutter() {
    // Add a CSS rule that hides forum noise when declutter is on.
    var style = document.createElement("style");
    style.id = NS + "-declutter-style";
    style.textContent =
      "html." + NS + "-declutter .sign," +
      "html." + NS + "-declutter .signature," +
      "html." + NS + "-declutter .poster .rank," +
      "html." + NS + "-declutter .authi .xg1{padding-right:0!important;}" +
      "html." + NS + "-declutter .psth," +
      "html." + NS + "-declutter .pi," +
      "html." + NS + "-declutter .plhin .plc .pls .pil," +
      "html." + NS + "-declutter #pt," +
      "html." + NS + "-declutter .bm," +
      "html." + NS + "-declutter .tl[data-injected='forum-chrome']{display:none!important;}",
      /* .pct (post content table) and .wp (page wrapper) are ancestor
         containers — only hide them in gallery view, not forum view. */
      "html." + NS + "-view-gallery." + NS + "-declutter .pct," +
      "html." + NS + "-view-gallery." + NS + "-declutter .wp{display:none!important;}";
    if (document.getElementById(NS + "-declutter-style")) return;
    document.head.appendChild(style);
  }
  /**
   * Wrap the existing thread content with a marker class so the gallery-view
   * CSS hides it. Discuz renders the thread inside one big wrapper element;
   * we look for it via plausible selectors.
   */
  function hideNativeWhenGallery() {
    var candidates = [
      "#postlist",                        // chiphell & many Discuz threads
      ".t table",                         // fallback
      "[id^='postlist_']",
      "form#moderate",
      ".plhin",
    ];
    var markerCls = NS + "-native-hidden";
    for (var i = 0; i < candidates.length; i++) {
      var els = document.querySelectorAll(candidates[i]);
      if (els && els.length) {
        els.forEach(function (el) { el.classList.add(markerCls); });
        if (i === 0) {
          // The pagination block (`div.pg`) and footer `pgbtn` may live outside
          // #postlist. Class-hide them explicitly so they vanish with the body.
          document.querySelectorAll("div.pg, .pgbtn, #fd_page_top, #fd_page_bottom").forEach(
            function (el) { el.classList.add(markerCls); }
          );
          return;
        }
      }
    }
  }
  function buildControlBar(settings, ctx) {
    var bar = el("div", NS + "-bar");
    var seg = el("div", NS + "-seg", { role: "group" });
    var forumBtn = el("button", null, {
      type: "button",
      "aria-label": "Show forum view",
    });
    forumBtn.textContent = "\u8bba\u575b";
    var galleryBtn = el("button", null, {
      type: "button",
      "aria-label": "Show gallery view",
    });
    galleryBtn.textContent = "\u753b\u5eca";
    seg.appendChild(forumBtn);
    seg.appendChild(galleryBtn);
    bar.appendChild(seg);

    var declutterBtn = el("button", NS + "-btn", { type: "button" });
    declutterBtn.textContent = "\u9690\u85cf\u5143\u7d20";
    bar.appendChild(declutterBtn);

    var externalBtn = el("button", NS + "-btn", { type: "button" });
    externalBtn.textContent = "\u5916\u90e8\u56fe";
    bar.appendChild(externalBtn);

    var opOnlyBtn = el("button", NS + "-btn", { type: "button" });
    opOnlyBtn.textContent = "\u53ea\u770b\u697c\u4e3b";
    bar.appendChild(opOnlyBtn);

    var quotedBtn = el("button", NS + "-btn", { type: "button" });
    quotedBtn.textContent = "\u9690\u85cf\u5f15\u7528";
    bar.appendChild(quotedBtn);

    var autoLoadBtn = el("button", NS + "-btn", { type: "button" });
    autoLoadBtn.textContent = "\u4e0b\u62c9\u52a0\u8f7d";
    bar.appendChild(autoLoadBtn);

    var spacer = el("div", NS + "-spacer");
    bar.appendChild(spacer);

    var pageInfo = el("span", NS + "-pageinfo");
    pageInfo.textContent = "\u7b2c " + ctx.pageNumber + " / " + (ctx.lastPageNumber || "?") + " \u9875";
    bar.appendChild(pageInfo);

    if (ctx.previousUrl) {
      var prevBtn = el("a", NS + "-btn", { href: ctx.previousUrl });
      prevBtn.textContent = "\u2039 \u4e0a\u4e00\u9875";
      bar.appendChild(prevBtn);
    }
    if (ctx.nextUrl) {
      var nextBtn = el("a", NS + "-btn", { href: ctx.nextUrl });
      nextBtn.textContent = "\u4e0b\u4e00\u9875 \u203a";
      bar.appendChild(nextBtn);
    }
    var jumpLabel = el("label", NS + "-btn");
    var jumpInput = el("input", NS + "-jump", {
      type: "number",
      min: "1",
      max: String(ctx.lastPageNumber || 99),
      placeholder: "\u8df3\u8f6c",
      "aria-label": "Jump to page",
    });
    jumpLabel.style.padding = "0";
    var jumpText = el("span", null, {});
    jumpText.textContent = "Go";
    jumpLabel.appendChild(jumpInput);
    jumpLabel.appendChild(document.createTextNode(" "));
    var goBtn = el("button", NS + "-btn", { type: "button" });
    goBtn.textContent = "\u8df3\u8f6c";
    goBtn.addEventListener("click", goToPage);
    bar.appendChild(jumpLabel);
    bar.appendChild(goBtn);

    var helpBtn = el("button", NS + "-btn", { type: "button" });
    helpBtn.textContent = "?";
    helpBtn.title = "Keyboard shortcuts";
    helpBtn.addEventListener("click", function () { ctx.helpModal.open(); });
    bar.appendChild(helpBtn);

    var loadStatus = el("div", NS + "-load-status", { "aria-live": "polite" });
    bar.appendChild(loadStatus);

    function syncToggles() {
      forumBtn.setAttribute("aria-pressed", String(settings.view === "forum"));
      galleryBtn.setAttribute("aria-pressed", String(settings.view === "gallery"));
      declutterBtn.setAttribute("aria-pressed", String(settings.declutter));
      externalBtn.setAttribute("aria-pressed", String(settings.includeExternalImages));
      opOnlyBtn.setAttribute("aria-pressed", String(settings.opOnly));
      quotedBtn.setAttribute("aria-pressed", String(settings.hideQuotedImages));
      autoLoadBtn.setAttribute("aria-pressed", String(settings.autoLoadNextPage));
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
      rebuildFilter();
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
      if (!settings.includeExternalImages) {
        // Re-parse the page in gallery view with externals disabled.
        ctx.reparseRequest && ctx.reparseRequest();
      }
      syncToggles();
    });
    opOnlyBtn.addEventListener("click", function () {
      settings.opOnly = !settings.opOnly;
      saveSettings(settings);
      ctx.filterChanged && ctx.filterChanged();
      syncToggles();
    });
    quotedBtn.addEventListener("click", function () {
      settings.hideQuotedImages = !settings.hideQuotedImages;
      saveSettings(settings);
      ctx.reparseRequest && ctx.reparseRequest();
      syncToggles();
    });
    autoLoadBtn.addEventListener("click", function () {
      settings.autoLoadNextPage = !settings.autoLoadNextPage;
      saveSettings(settings);
      syncToggles();
    });

    function goToPage() {
      var v = parseInt(jumpInput.value, 10);
      if (!v || v < 1) return;
      var targetUrl = ctx.buildPageUrl && ctx.buildPageUrl(v);
      if (targetUrl) location.href = targetUrl;
    }
    jumpInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); goToPage(); }
    });

    syncToggles();
    return { bar: bar, syncToggles: syncToggles, loadStatus: loadStatus, autoLoadBtn: autoLoadBtn };
  }

  // ---------------------------------------------------------------------------
  // 13. Pagination helpers (auto-load next page)
  // ---------------------------------------------------------------------------
  function buildPageUrlForLegacy(tid, pageNumber) {
    return (
      "/forum.php?mod=viewthread&tid=" + tid +
      "&extra=page%3D1&page=" + pageNumber
    );
  }
  function buildPageUrlForRewrite(tid, pageNumber) {
    return "/thread-" + tid + "-" + pageNumber + "-1.html";
  }
  function buildPageUrl(tid, pageNumber, isRewrite) {
    if (isRewrite) return buildPageUrlForRewrite(tid, pageNumber);
    return buildPageUrlForLegacy(tid, pageNumber);
  }

  // ---------------------------------------------------------------------------
  // 14. Auto-load loop
  // ---------------------------------------------------------------------------
  function createAutoLoader(ctx) {
    var sentinel = el("div", NS + "-sentinel");
    ctx.galleryRoot.appendChild(sentinel);
    var observer = null;
    function setStatus(text, color) {
      if (!ctx.bar || !ctx.bar.loadStatus) return;
      ctx.bar.loadStatus.textContent = text;
      if (color) ctx.bar.loadStatus.style.color = color;
    }
    async function loadNext() {
      if (!ctx.settings.autoLoadNextPage) return;
      if (!ctx.parsed.nextUrl) {
        setStatus(ctx.parsed.lastPageNumber ? "\u5df2\u52a0\u8f7d\u5230\u672b\u9875\u3002" : "", null);
        observer && observer.disconnect();
        return;
      }
      if (ctx.nextPageLoadInFlight) return;
      ctx.nextPageLoadInFlight = true;
      setStatus("\u6b63\u5728\u52a0\u8f7d\u4e0b\u4e00\u9875\u2026", "#7db4ff");
      try {
        var res = await fetch(ctx.parsed.nextUrl, { credentials: "include" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        var text = await res.text();
        var doc = new DOMParser().parseFromString(text, "text/html");
        var nextParsed = parsePage(
          doc,
          ctx.parsed.nextUrl,
          ctx.settings.includeExternalImages
        );
        if (!nextParsed.posts.length) {
          setStatus("\u4e0b\u4e00\u9875\u672a\u53d1\u73b0\u53ef\u7528\u56fe\u7247\u3002", "#e0a65b");
          ctx.parsed.nextUrl = nextParsed.nextUrl || null;
          ctx.parsed.lastPageNumber = nextParsed.lastPageNumber || nextParsed.pageNumber || ctx.parsed.lastPageNumber;
          ctx.refreshLightboxRef && ctx.refreshLightboxRef();
          return;
        }
        ctx.flat.push.apply(ctx.flat, toGalleryItems(nextParsed));
        ctx.gallery && ctx.gallery.append(toGalleryItems(nextParsed));
        ctx.parsed.nextUrl = nextParsed.nextUrl || null;
        ctx.parsed.lastPageNumber = nextParsed.lastPageNumber || nextParsed.pageNumber || ctx.parsed.lastPageNumber;
        ctx.refreshLightboxRef && ctx.refreshLightboxRef();
        setStatus(
          "\u5df2\u52a0\u8f7d\u7b2c " + nextParsed.pageNumber + " \u9875\u3002" +
            (ctx.flat.length > 1 ? " \u5176\u4e2d\u56fe\u7247\u6570\uff1a" : ""),
          null
        );
      } catch (e) {
        warn("Auto-load failed", e);
        setStatus("\u4e0b\u4e00\u9875\u52a0\u8f7d\u5931\u8d25\u3002", "#ff8060");
      } finally {
        ctx.nextPageLoadInFlight = false;
      }
    }
    function start() {
      if (observer || !ctx.settings.autoLoadNextPage) return;
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) loadNext();
        });
      }, { rootMargin: "200px" });
      observer.observe(sentinel);
      // Also observe the gallery grid itself for the auto-loaders who scroll
      // through quickly.
      ctx.gallery && ctx.gallery.grid && observer.observe(ctx.gallery.grid);
    }
    function stop() {
      observer && observer.disconnect();
      observer = null;
    }
    return { start: start, stop: stop, loadNext: loadNext };
  }

  // ---------------------------------------------------------------------------
  // 15. Boot
  // ---------------------------------------------------------------------------
  function initDemo(data) {
    // data is a ParsedPage. Builds a fake CHH thread structure for visual testing.
    injectStyles();
    var settings = loadSettings();
    var decoded = data && data.posts && data.posts.length
      ? {
          pageNumber: data.pageNumber || 1,
          lastPageNumber: data.lastPageNumber || 1,
          nextUrl: data.nextUrl || null,
        }
      : { pageNumber: 1, lastPageNumber: 1, nextUrl: null };

    var parsed = data || { url: location.href, posts: [], pageNumber: 1, nextUrl: null, lastPageNumber: 1 };
    var flat = toGalleryItems(parsed);
    var factory = {
      parsed: parsed,
      flat: flat,
      settings: settings,
    };
    var galleryRoot = el("div", NS + "-gallery-root");
    var gallery = createGallery(galleryRoot, flat.slice(), function (idx, trigger) {
      factory.lightbox.open(idx, trigger);
    }, function (post) { factory.postModal.open(post); });
    factory.gallery = gallery;
    factory.galleryRoot = galleryRoot;
    factory.lightbox = createLightbox(flat, function (post) { factory.postModal.open(post); });
    factory.postModal = createPostModal();
    factory.helpModal = createHelpModal();
    factory.bar = null;
    factory.refreshLightboxRef = function () { factory.lightbox.refreshItems(); };
    factory.buildPageUrl = function (target) { return buildPageUrlForLegacy("2852600", target); };

    var bar = buildControlBar(settings, {
      pageNumber: parsed.pageNumber,
      lastPageNumber: parsed.lastPageNumber,
      previousUrl: null,
      nextUrl: parsed.nextUrl,
      buildPageUrl: function (target) { return buildPageUrlForLegacy("2852600", target); },
      helpModal: factory.helpModal,
      reparseRequest: function () { rebuildFilter(); },
      filterChanged: function () { rebuildFilter(); },
    });
    factory.bar = bar;

    document.body.insertBefore(bar.bar, document.body.firstChild);
    var summary = el("div", NS + "-summary");
    summary.innerHTML = "\u9879\u76ee\u540d\u79f0\uff1a<strong>BW2026</strong> \u00b7 \u603b\u8ba1\u8d27\u5e01\u6570\u91cf\uff1a<strong>" + flat.length + "</strong> \u4e2a\u53ef\u6d4f\u89c8\u7684\u56fe\u7247\u3002";
    galleryRoot.appendChild(summary);
    galleryRoot.appendChild(gallery.grid);
    document.body.insertBefore(galleryRoot, document.body.firstChild);

    function rebuildFilter() {
      // Re-render the gallery with current filters applied to `flat`.
      gallery.grid.textContent = "";
      items.length = 0;
      var items = gallery.grid.__items__ = gallery.grid.__items__ || [];
      items.length = 0;
      var filtered = flat.filter(function (it) { return !shouldHide(it, settings); });
      filtered.forEach(function (it, idx) {
        gallery.grid.appendChild(buildCard(it, idx, function (i, trigger) {
          // Re-map idx on the live filtered list.
          var liveIdx = items.indexOf(it);
          factory.lightbox.open(liveIdx, trigger);
        }, function (post) { factory.postModal.open(post); }));
        items.push(it);
      });
      empty.style.display = filtered.length ? "none" : "";
    }
    var empty = gallery.grid.parentNode.querySelector("." + NS + "-empty");
    function shouldHide(item, settings) {
      if (settings.opOnly && parsed.posts.length > 0 && item.post.author !== parsed.posts[0].author) return true;
      return false;
    }
    // Wire global key handler for demo (matches production behavior).
    document.addEventListener("keydown", function (e) {
      if (!e) return;
      var tgt = e.target;
      if (tgt && /input|textarea|select/i.test(tgt.tagName)) return;
      if ((tgt && tgt.isContentEditable) || e.altKey || e.ctrlKey || e.metaKey) return;
      var openDialog = document.querySelector("dialog." + NS + "-lightbox[open], dialog." + NS + "-post-modal[open], dialog." + NS + "-help[open]");
      if (openDialog) return;
      if (e.key === "?") { factory.helpModal.open(); e.preventDefault(); }
      else if (e.key === "f") { settings.view = "forum"; saveSettings(settings); applyView(settings); bar.syncToggles(); }
      else if (e.key === "g") { settings.view = "gallery"; saveSettings(settings); applyView(settings); rebuildFilter(); bar.syncToggles(); }
      else if (e.key === "d") { settings.declutter = !settings.declutter; saveSettings(settings); applyDeclutter(settings); bar.syncToggles(); }
      else if (e.key === "a") { settings.autoLoadNextPage = !settings.autoLoadNextPage; saveSettings(settings); bar.syncToggles(); }
      else if (e.key === "o") { settings.opOnly = !settings.opOnly; saveSettings(settings); rebuildFilter(); bar.syncToggles(); }
      else if (e.key === "q") { settings.hideQuotedImages = !settings.hideQuotedImages; saveSettings(settings); rebuildFilter(); bar.syncToggles(); }
      else if (e.key === "p") { var prev = parsed.previousUrl; if (prev) location.href = prev; }
      else if (e.key === "n") { var next = parsed.nextUrl; if (next) location.href = next; }
      else if (e.key === "l") {
        // Re-fill flat and re-do gallery in loop.
        var next2 = factory.parsed.nextUrl;
        if (!next2) return;
        loadNextPageInline(next2);
      }
    });
    function loadNextPageInline(url) {
      fetch(url, { credentials: "include" })
        .then(function (r) { return r.ok ? r.text() : Promise.reject(new Error("HTTP " + r.status)); })
        .then(function (text) {
          var doc = new DOMParser().parseFromString(text, "text/html");
          var nextParsed = parsePage(doc, url, settings.includeExternalImages);
          nextParsed.posts.forEach(function (p) {
            flat.push.apply(flat, p.images.map(function (image) { return { image: image, post: p }; }));
          });
          factory.parsed.nextUrl = nextParsed.nextUrl || null;
          factory.lightbox.refreshItems();
          rebuildFilter();
        })
        .catch(function (e) { warn("Manual next page load failed", e); });
    }
    factory.loadNextPageInline = loadNextPageInline;
    settings.view = settings.view || "gallery";
    applyView(settings);
    applyDeclutter(settings);
    rebuildFilter();
    return factory;
  }

  function initReal() {
    var settings = loadSettings();
    injectStyles();
    applyModClutter();
    applyDeclutter(settings);

    var parsed = parsePage(document, location.href, settings.includeExternalImages);
    var flat = toGalleryItems(parsed);
    var galleryRoot = el("div", NS + "-gallery-root");
    var factory = {
      parsed: parsed,
      flat: flat,
      settings: settings,
      nextPageLoadInFlight: false,
      galleryRoot: galleryRoot,
    };
    var gallery = createGallery(galleryRoot, flat.slice(), function (idx, trigger) {
      factory.lightbox.open(idx, trigger);
    }, function (post) { factory.postModal.open(post); });
    factory.gallery = gallery;
    factory.lightbox = createLightbox(flat, function (post) { factory.postModal.open(post); });
    factory.postModal = createPostModal();
    factory.helpModal = createHelpModal();
    factory.refreshLightboxRef = function () { factory.lightbox.refreshItems(); };

    var tid = threadIdFromUrl(location.href) || "";
    var isRewrite = PATHNAME_REWRITE_RE.test(location.pathname);
    factory.buildPageUrl = function (target) {
      return buildPageUrl(tid, target, isRewrite);
    };
    var bar = buildControlBar(settings, {
      pageNumber: parsed.pageNumber,
      lastPageNumber: parsed.lastPageNumber,
      previousUrl: parsed.previousUrl,
      nextUrl: parsed.nextUrl,
      gateway: null,
      buildPageUrl: factory.buildPageUrl,
      helpModal: factory.helpModal,
      reparseRequest: function () {
        var fresh = parsePage(document, location.href, settings.includeExternalImages);
        factory.parsed.posts = fresh.posts;
        factory.flat = toGalleryItems(fresh);
        factory.lightbox.updateItems(factory.flat);
        factory.gallery.grid.textContent = "";
        var live = factory.flat.slice();
        factory.gallery.append(live);
        factory.refreshLightboxRef();
      },
      filterChanged: function () { updateOpOnlyVisibility(); },
    });
    factory.bar = bar;
    factory.bar.bar.classList.add(NS + "-real-bar");
    var order = [];
    var cardData = [];
    flat.forEach(function (it, idx) {
      order.push(it);
      cardData.push(it);
    });

    function isHidden(item) {
      if (settings.opOnly && parsed.posts.length && item.post.author !== parsed.posts[0].author) return true;
      return false;
    }
    function updateOpOnlyVisibility() {
      var grid = factory.gallery.grid;
      var cards = grid.children;
      var items = factory.flat;
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        if (i < items.length && isHidden(items[i])) {
          card.style.display = "none";
        } else {
          card.style.display = "";
        }
      }
    }

    hideNativeWhenGallery();
    document.body.insertBefore(bar.bar, document.body.firstChild);
    var summary = el("div", NS + "-summary");
    var titleEl = document.querySelector("#thread_subject, h1.ts, #nv_first strong");
    var titleText = titleEl ? normalizeWhitespace(titleEl.textContent) || "Chiphell thread" : "Chiphell thread";
    summary.innerHTML =
      "\u4e3b\u9898\uff1a<strong>" + escapeHtml(titleText) + "</strong> \u00b7 \u7b2c " + parsed.pageNumber +
      " / " + (parsed.lastPageNumber || "?") + " \u9875 \u00b7 \u56fe\u7247\uff1a<strong>" + flat.length + "</strong>";
    galleryRoot.appendChild(summary);
    galleryRoot.appendChild(gallery.grid);
    document.body.insertBefore(galleryRoot, document.body.firstChild);

    var loader = createAutoLoader(factory);
    factory.loader = loader;
    if (settings.autoLoadNextPage) loader.start();

    document.addEventListener("keydown", function (e) {
      if (!e) return;
      var tgt = e.target;
      if (tgt && /input|textarea|select/i.test(tgt.tagName)) return;
      if ((tgt && tgt.isContentEditable) || e.altKey || e.ctrlKey || e.metaKey) return;
      var openDialog = document.querySelector(
        "dialog." + NS + "-lightbox[open], dialog." + NS + "-post-modal[open], dialog." + NS + "-help[open]"
      );
      if (openDialog) return;
      var lightboxOpen = document.querySelector("dialog." + NS + "-lightbox[open]");
      if (lightboxOpen) {
        if (e.key === "i") { lightboxOpen.querySelector("." + NS + "-lb-info-toggle").click(); e.preventDefault(); }
        return;
      }
      if (e.key === "?") { factory.helpModal.open(); e.preventDefault(); }
      else if (e.key === "f") { settings.view = "forum"; saveSettings(settings); applyView(settings); bar.syncToggles(); }
      else if (e.key === "g") { settings.view = "gallery"; saveSettings(settings); applyView(settings); updateOpOnlyVisibility(); bar.syncToggles(); }
      else if (e.key === "d") { settings.declutter = !settings.declutter; saveSettings(settings); applyDeclutter(settings); bar.syncToggles(); }
      else if (e.key === "a") {
        settings.autoLoadNextPage = !settings.autoLoadNextPage;
        saveSettings(settings);
        if (settings.autoLoadNextPage) loader.start(); else loader.stop();
        bar.syncToggles();
      }
      else if (e.key === "o") {
        settings.opOnly = !settings.opOnly;
        saveSettings(settings);
        updateOpOnlyVisibility();
        bar.syncToggles();
      }
      else if (e.key === "q") {
        settings.hideQuotedImages = !settings.hideQuotedImages;
        saveSettings(settings);
        bar.syncToggles();
        var fresh = parsePage(document, location.href, settings.includeExternalImages);
        factory.parsed.posts = fresh.posts;
        factory.flat = toGalleryItems(fresh);
        factory.lightbox.updateItems(factory.flat);
        factory.gallery.grid.textContent = "";
        factory.gallery.append(factory.flat.slice());
        factory.refreshLightboxRef();
      }
      else if (e.key === "p") { if (parsed.previousUrl) location.href = parsed.previousUrl; }
      else if (e.key === "n") { if (parsed.nextUrl) location.href = parsed.nextUrl; }
      else if (e.key === "l") { loader.loadNext(); }
    });

    applyView(settings);
    updateOpOnlyVisibility();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------------------------------------------------------------------------
  // 16. Public hooks (help the demo page reuse the production code)
  // ---------------------------------------------------------------------------
  window.CHHGALLERY = {
    version: "0.1.0",
    initDemo: initDemo,
    initReal: initReal,
    parsePage: parsePage,
    toGalleryItems: toGalleryItems,
    settings: DEFAULT_SETTINGS,
  };

  if (hostIsChh) {
    initReal();
  }
  // Demo entry is invoked via window.CHHGALLERY.initDemo(data).
})();
