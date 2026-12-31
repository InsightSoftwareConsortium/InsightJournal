// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 NumFOCUS, Inc.

/**
 * Create a function that downloads a file from the first source that has it.
 *
 * The same file can be available from several places, here an IPFS gateway
 * and the journal archive. Sources are tried in the order given. Every source
 * but the last gets one attempt (`once`); the last one is fetched with
 * retries (`retry`). A host that fails `maxFailures` times in a row is skipped
 * for the rest of the run, so a gateway that is down costs a few requests
 * instead of one per file. The last source is never skipped.
 *
 * @param {object} fetchers
 * @param {(url: string) => Promise<Response>} fetchers.once Single attempt; rejects on failure.
 * @param {(url: string) => Promise<Response>} fetchers.retry Attempt with retries; rejects on failure.
 * @param {number} [fetchers.maxFailures] Consecutive failures after which a host is skipped.
 * @param {(host: string) => void} [fetchers.onSkip] Called when a host starts being skipped.
 * @returns {(urls: (string | null | undefined)[]) => Promise<Buffer>} Resolves to the
 *   content of the file; rejects when no source has it.
 */
export function createFetchFirst({ once, retry, maxFailures = 3, onSkip }) {
  /** @type {Map<string, number>} consecutive failures per host */
  const failures = new Map();

  return async function fetchFirst(urls) {
    const sources = urls.filter(Boolean);
    let lastError = new Error("No source for this file");

    for (const [index, url] of sources.entries()) {
      const isLast = index === sources.length - 1;
      const host = new URL(url).host;
      if (!isLast && (failures.get(host) ?? 0) >= maxFailures) {
        continue;
      }

      try {
        const response = await (isLast ? retry(url) : once(url));
        const content = Buffer.from(await response.arrayBuffer());
        // An empty file is a failed source: DeSci lists some manuscripts with 0 bytes
        if (content.length === 0) {
          throw new Error(`Empty file from ${url}`);
        }
        failures.set(host, 0);
        return content;
      } catch (error) {
        const count = (failures.get(host) ?? 0) + 1;
        failures.set(host, count);
        if (!isLast && count === maxFailures) {
          onSkip?.(host);
        }
        lastError = error;
      }
    }

    throw lastError;
  };
}
