// src/utils/pageObservation.mjs

// Runs in the current browser document only.
// Does not access cookies, storage, private framework objects,
// request bodies, authorization headers, or WebSocket payloads.

export function collectRenderedReferences() {
  const rows = [];
  const seen = new Set();

  const currentDocument = window.document;
  const currentOrigin = window.location.origin;

  let nodes = 0;
  let shadows = 0;
  let frames = 0;

  const MAX_RESULTS = 300;
  const MAX_NODES = 6000;
  const MAX_DEPTH = 6;
  const MAX_RESOURCES = 1200;
  const MAX_TEXT_LENGTH = 100000;

  const api =
    /(?:\/api(?:[/?]|$)|\/v\d+(?:[/?]|$)|\/graphql(?:[/?]|$)|\.json(?:[?#]|$)|\/wp-json|\/openapi|\/rest(?:[/?]|$)|\/rpc(?:[/?]|$)|\/feed(?:[/?]|$)|\/ajax(?:[/?]|$)|\/odata(?:[/?]|$)|\/trpc(?:[/?]|$))/i;

  const restrictedParameters =
    /token|secret|password|authorization|credential|signature|session|api.?key|^key$|^sig$|csrf|nonce/i;

  const restrictedPaths =
    /(?:^|\/)(?:admin|login|logout|signin|signup|oauth|auth|token|password|session|account|checkout|payment)(?:\/|$)/i;

  /**
   * Normalize and register an endpoint candidate.
   */
  function add(
    raw,
    base,
    evidence,
    observed = false,
    force = false,
    meta = {}
  ) {
    if (
      typeof raw !== "string" ||
      raw.length > 2048 ||
      rows.length >= MAX_RESULTS
    ) {
      return;
    }

    try {
      const value = raw.trim();

      if (!/^(?:https?:\/\/|\/|\.\.?\/)/i.test(value)) {
        return;
      }

      const url = new URL(value, base);

      if (!/^https?:$/.test(url.protocol)) {
        return;
      }

      if (url.username || url.password) {
        return;
      }

      if (
        [...url.searchParams.keys()].some((key) =>
          restrictedParameters.test(key)
        )
      ) {
        return;
      }

      if (restrictedPaths.test(url.pathname)) {
        return;
      }

      // Remove fragments and potentially sensitive query values.
      url.hash = "";
      url.search = "";

      if (!force && !api.test(url.href)) {
        return;
      }

      const key = `${url.href} ${evidence}`;

      if (seen.has(key)) {
        return;
      }

      seen.add(key);

      rows.push({
        url: url.href,
        sourceUrl: new URL(base).origin,
        evidence,
        method: "unknown",
        confidence: observed ? "high" : "medium",
        verification: observed ? "observed" : "unverified",
        ...meta,
      });
    } catch {
      // Ignore malformed or unsupported URLs.
    }
  }

  /**
   * Extract endpoint references from text and attributes.
   */
  function strings(value, base, evidence) {
    if (
      typeof value !== "string" ||
      value.length > MAX_TEXT_LENGTH
    ) {
      return;
    }

    add(value.trim(), base, evidence);

    const pattern =
      /(?:https?:\/\/[^\s'"<>\\]+|(?:\/|\.\.?\/)(?:api|v\d+|graphql|wp-json|rest|rpc|feed|ajax|odata|trpc)[^\s'"<>\\]*)/gi;

    for (const match of value.matchAll(pattern)) {
      add(match[0], base, evidence);

      if (rows.length >= MAX_RESULTS) {
        break;
      }
    }
  }

  /**
   * Inspect nested, publicly embedded JSON.
   */
  function json(value, base, evidence) {
    const stack = [value];
    let inspected = 0;

    while (
      stack.length &&
      inspected < 3000 &&
      rows.length < MAX_RESULTS
    ) {
      inspected += 1;

      const item = stack.pop();

      if (typeof item === "string") {
        strings(item, base, evidence);
      } else if (item && typeof item === "object") {
        stack.push(...Object.values(item).slice(0, 100));
      }
    }
  }

  /**
   * Inspect available browser Resource Timing records.
   */
  function perf(browserWindow, base) {
    try {
      if (!browserWindow || !browserWindow.performance) {
        return;
      }

      const entries = browserWindow.performance
        .getEntriesByType("resource")
        .slice(-MAX_RESOURCES);

      for (const entry of entries) {
        const resourceType = entry.initiatorType || "unknown";

        const isNetworkRequest = [
          "fetch",
          "xmlhttprequest",
          "beacon",
        ].includes(resourceType);

        add(
          entry.name,
          base,
          `Resource Timing ${resourceType}`,
          true,
          isNetworkRequest,
          {
            resourceType,
            durationMs: Math.round(entry.duration || 0),
          }
        );

        if (rows.length >= MAX_RESULTS) {
          break;
        }
      }
    } catch {
      // Resource Timing may be unavailable.
    }
  }

  /**
   * Recursively inspect the DOM, open Shadow DOM,
   * declarative shadow templates, and same-origin frames.
   */
  function walk(root, base, depth = 0, shadow = false) {
    if (
      !root ||
      typeof root.querySelectorAll !== "function" ||
      depth > MAX_DEPTH ||
      nodes >= MAX_NODES ||
      rows.length >= MAX_RESULTS
    ) {
      return;
    }

    const elements = root.querySelectorAll("*");

    for (const element of elements) {
      nodes += 1;

      if (
        nodes > MAX_NODES ||
        rows.length >= MAX_RESULTS
      ) {
        break;
      }

      const evidence = shadow
        ? "Open shadow DOM"
        : "Rendered DOM";

      const tagName = element.tagName || "";

      // Inspect URL-bearing and data attributes.
      for (const attribute of element.getAttributeNames()) {
        if (/^(?:href|src|action|content|data-)/i.test(attribute)) {
          strings(
            element.getAttribute(attribute),
            base,
            `${evidence} attribute`
          );
        }
      }

      // Inspect declarative open Shadow DOM.
      if (
        tagName === "TEMPLATE" &&
        element.content &&
        element.getAttribute("shadowrootmode") === "open"
      ) {
        shadows += 1;

        walk(
          element.content,
          base,
          depth + 1,
          true
        );
      }

      // Inspect JSON embedded in script elements.
      if (
        tagName === "SCRIPT" &&
        /json/i.test(element.type || "")
      ) {
        try {
          const content = element.textContent || "";

          if (content.length <= MAX_TEXT_LENGTH) {
            json(
              JSON.parse(content),
              base,
              `${evidence} JSON`
            );
          }
        } catch {
          // Ignore invalid embedded JSON.
        }
      }

      // Recursively inspect accessible open Shadow DOM.
      if (element.shadowRoot) {
        shadows += 1;

        walk(
          element.shadowRoot,
          base,
          depth + 1,
          true
        );
      }

      // Inspect accessible same-origin iframe documents.
      if (tagName === "IFRAME") {
        try {
          const frameDocument = element.contentDocument;

          // Explicit origin reference fixes the ESLint error.
          if (
            frameDocument &&
            frameDocument.location &&
            frameDocument.location.origin === currentOrigin
          ) {
            frames += 1;

            walk(
              frameDocument,
              frameDocument.baseURI,
              depth + 1
            );

            perf(
              frameDocument.defaultView,
              frameDocument.baseURI
            );
          }
        } catch {
          // Cross-origin or inaccessible iframe.
        }
      }

      // Inspect ordinary text nodes.
      if (
        tagName !== "SCRIPT" &&
        tagName !== "STYLE"
      ) {
        for (const child of element.childNodes) {
          if (child.nodeType === 3) {
            strings(
              child.textContent,
              base,
              `${evidence} text`
            );
          }
        }
      }
    }
  }

  // Collect existing browser resource records.
  perf(window, currentDocument.baseURI);

  // Inspect the current document and accessible descendants.
  walk(currentDocument, currentDocument.baseURI);

  return {
    candidates: rows,
    coverage: {
      nodes: Math.min(nodes, MAX_NODES),
      shadows,
      frames,
      resourceTiming: true,
      fullInterception: false,
      resultCount: rows.length,
      resultLimit: MAX_RESULTS,
      nodeLimit: MAX_NODES,
      truncated:
        nodes >= MAX_NODES ||
        rows.length >= MAX_RESULTS,
    },
  };
}

/**
 * Generate a standalone browser observation script.
 *
 * The generated script runs locally and downloads its results.
 * It does not upload information to a remote server.
 */
export function observationScript() {
  return `
/*
 * ScrapeWebsite Local Observation
 *
 * Run only in an anonymous browser tab on a site
 * you are permitted to inspect.
 *
 * No cookies, storage, authorization headers,
 * request bodies, or remote uploads.
 */

(() => {
  const report = (${collectRenderedReferences.toString()})();

  const blob = new Blob(
    [JSON.stringify(report, null, 2)],
    { type: "application/json" }
  );

  const downloadUrl = URL.createObjectURL(blob);

  const anchor = window.document.createElement("a");

  anchor.href = downloadUrl;
  anchor.download = "scrapewebsite-observation.json";

  window.document.body.appendChild(anchor);

  anchor.click();
  anchor.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(downloadUrl);
  }, 1000);
})();
`;
}