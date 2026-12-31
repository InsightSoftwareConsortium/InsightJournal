// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 NumFOCUS, Inc.

/**
 * The journal archive: where it is, and how a page falls back to it for a
 * file its IPFS gateway does not deliver. Used by the prefetch, at build time
 * and in the browser.
 */

/** Base URL of the journal archive. Set ARCHIVE_URL at build time to use a copy. */
export const archiveUrl = (
  globalThis.process?.env.ARCHIVE_URL ||
  "https://huggingface.co/datasets/InsightSoftwareConsortium/InsightJournal/resolve/main"
).replace(/\/+$/, "");

/**
 * URL of a file in the archive, from its path there.
 *
 * @param {string} path - Path of the file in the archive
 * @param {string} [base] - Base URL of the archive
 * @returns {string}
 */
export function archiveFileUrl(path, base = archiveUrl) {
  return `${base}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * Wrap `fetch` so that a file its gateway does not deliver comes from the
 * archive. The gateway gets `timeoutMs` to start answering. A gateway host
 * that failed once is not asked again. Requests for other URLs pass through.
 *
 * @param {typeof fetch} fetchImpl - The fetch to wrap
 * @param {Map<string, string>} fallbacks - Gateway URL of a file -> its archive URL
 * @param {number} [timeoutMs] - Time the gateway has to start answering
 * @returns {typeof fetch}
 */
export function createFallbackFetch(fetchImpl, fallbacks, timeoutMs = 5000) {
  const failedHosts = new Set();
  return async function fallbackFetch(input, init) {
    const fallback = fallbacks.get(String(input));
    if (!fallback) return fetchImpl(input, init);
    const host = new URL(input).host;
    if (!failedHosts.has(host)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(input, {
          ...init,
          signal: controller.signal,
        });
        if (response.ok) return response;
      } catch {
        // No answer, or none in time: the archive has the same file
      } finally {
        clearTimeout(timer);
      }
      failedHosts.add(host);
    }
    return fetchImpl(fallback, init);
  };
}

/**
 * In the browser: take a publication's files from the archive when their
 * gateway fails. Entries without `path` (not from the archive) are left alone.
 *
 * @param {{url: string, path?: string}[]} files - Download entries of the publication
 * @param {string} base - Base URL of the archive
 */
export function installArchiveFallback(files, base) {
  const fallbacks = new Map(
    files
      .filter((file) => file.path)
      .map((file) => [file.url, archiveFileUrl(file.path, base)]),
  );
  if (fallbacks.size === 0) return;
  // Replacing fetch also covers the requests the image viewers make themselves
  window.fetch = createFallbackFetch(window.fetch.bind(window), fallbacks);
  // shortcut: an <img> gets no timeout, so an image waits on a gateway that
  // never answers; load images with fetch if a gateway starts to hang
  document.addEventListener(
    "error",
    ({ target }) => {
      const fallback =
        target instanceof HTMLImageElement && fallbacks.get(target.src);
      if (fallback) target.src = fallback;
    },
    true,
  );
}
