// GitHub Inbox PR Labels
//
// Runs in the MAIN world (the page's own JS context) on
// https://github.com/pulls/inbox*, which covers every section
// (team-review-requested, your-drafts, waiting-for-review,
// needs-action, ready-to-merge, merge-queue, ...) since GitHub loads
// them all from the same client-side app and the same
// /pulls/inbox/queries?filter=... endpoint.
//
// Strategy:
//   1. Patch window.fetch (and XMLHttpRequest, as a fallback) so we can
//      read the JSON responses the page itself requests. We never make
//      our own network calls and never need extra permissions.
//   2. Build a map of "owner/repo#number" -> labels[] from those
//      responses.
//   3. Watch the DOM for PR rows (`a[href*="/pull/"]`) and, once we know
//      a given PR's labels, inject small colored badges right after its
//      link.

(function () {
  if (window.__ghInboxLabelsInstalled) return;
  window.__ghInboxLabelsInstalled = true;

  const INBOX_QUERY_PATH = "/pulls/inbox/queries";

  /** @type {Map<string, Array<{name: string, color: string, description?: string}>>} */
  const prLabelMap = new Map();

  function keyFor(repoNameWithOwner, number) {
    return `${repoNameWithOwner}#${number}`;
  }

  function extractFromPayload(json) {
    try {
      const results = json && json.payload && json.payload.pullsInboxSurfaceContentRoute && json.payload.pullsInboxSurfaceContentRoute.results;
      if (!Array.isArray(results)) return;
      for (const item of results) {
        if (!item || item.itemType !== "pull_request") continue;
        if (!item.repoNameWithOwner || !item.number) continue;
        prLabelMap.set(keyFor(item.repoNameWithOwner, item.number), item.labels || []);
      }
      console.debug(`[gh-inbox-labels] captured ${results.length} PR(s), map size now ${prLabelMap.size}`);
      scheduleInject();
    } catch (err) {
      console.warn("[gh-inbox-labels] failed to parse inbox payload", err);
    }
  }

  // --- fetch interception -----------------------------------------------
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    try {
      const url = typeof args[0] === "string" ? args[0] : args[0] && args[0].url;
      if (url && url.includes(INBOX_QUERY_PATH)) {
        console.debug(`[gh-inbox-labels] intercepted fetch: ${url}`);
        response
          .clone()
          .json()
          .then(extractFromPayload)
          .catch((err) => console.warn("[gh-inbox-labels] failed to read fetch response json", err));
      }
    } catch (err) {
      // never let our instrumentation break the page's real request
    }
    return response;
  };

  // --- XHR interception (fallback, in case anything uses XHR) -----------
  const OriginalXHR = window.XMLHttpRequest;
  function PatchedXHR() {
    const xhr = new OriginalXHR();
    const originalOpen = xhr.open;
    let requestUrl = "";
    xhr.open = function (method, url, ...rest) {
      requestUrl = url;
      return originalOpen.call(xhr, method, url, ...rest);
    };
    xhr.addEventListener("load", function () {
      try {
        if (requestUrl && requestUrl.includes(INBOX_QUERY_PATH) && typeof xhr.responseText === "string") {
          console.debug(`[gh-inbox-labels] intercepted xhr: ${requestUrl}`);
          extractFromPayload(JSON.parse(xhr.responseText));
        }
      } catch (err) {
        // ignore parse failures
      }
    });
    return xhr;
  }
  PatchedXHR.prototype = OriginalXHR.prototype;
  window.XMLHttpRequest = PatchedXHR;

  // --- DOM injection ------------------------------------------------------
  function parsePermalink(href) {
    if (!href) return null;
    const m = href.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:[/?#].*)?$/);
    if (!m) return null;
    return { repoNameWithOwner: `${m[1]}/${m[2]}`, number: m[3] };
  }

  function pickTextColor(hexColor) {
    const hex = hexColor.replace("#", "");
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.6 ? "#1b1f24" : "#ffffff";
  }

  function makeBadge(label) {
    const span = document.createElement("span");
    span.className = "ghi-label-badge";
    span.textContent = label.name;
    const bg = `#${label.color}`;
    span.style.backgroundColor = bg;
    span.style.color = pickTextColor(bg);
    if (label.description) span.title = label.description;
    return span;
  }

  function injectBadges() {
    const anchors = document.querySelectorAll('a[href*="/pull/"]');
    anchors.forEach((a) => {
      if (a.dataset.ghiBadged === "1") return;

      const parsed = parsePermalink(a.href);
      if (!parsed) return;

      const key = keyFor(parsed.repoNameWithOwner, parsed.number);
      if (!prLabelMap.has(key)) return; // no data yet for this PR, try again later

      // We now have final data for this PR — don't reprocess it again.
      a.dataset.ghiBadged = "1";

      const labels = prLabelMap.get(key);
      if (!labels || labels.length === 0) return;

      // Avoid inserting twice into the same row.
      const row = a.closest('li, [role="listitem"], .Box-row') || a.parentElement;
      if (row && row.querySelector(".ghi-label-container")) return;

      const container = document.createElement("span");
      container.className = "ghi-label-container";
      labels.forEach((label) => container.appendChild(makeBadge(label)));
      a.insertAdjacentElement("afterend", container);
      console.debug(`[gh-inbox-labels] injected ${labels.length} labels for ${key}`, labels);
    });
  }

  let injectScheduled = false;
  function scheduleInject() {
    if (injectScheduled) return;
    injectScheduled = true;
    requestAnimationFrame(() => {
      injectScheduled = false;
      injectBadges();
    });
  }

  const observer = new MutationObserver(scheduleInject);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  scheduleInject();
  console.info("[gh-inbox-labels] loaded, waiting for /pulls/inbox/queries responses...");
})();
