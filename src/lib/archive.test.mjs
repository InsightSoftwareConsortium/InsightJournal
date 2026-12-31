// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 NumFOCUS, Inc.

import assert from "node:assert/strict";
import { test } from "node:test";

import { archiveFileUrl, createFallbackFetch } from "./archive.mjs";

const GATEWAY = "https://gateway.example/ipfs/cid";
const ARCHIVE = "https://archive.example/publications/1/a.txt";
const FALLBACKS = new Map([[GATEWAY, ARCHIVE]]);

/** A fetch that records its calls; `answers` maps a URL to a status, "hang" or "error" */
function fakeFetch(answers) {
  const calls = [];
  const fetchImpl = (url, init) => {
    calls.push([String(url), init]);
    const answer = answers[url] ?? 200;
    if (answer === "error") return Promise.reject(new TypeError("Failed to fetch"));
    if (answer === "hang") {
      return new Promise((_, reject) =>
        init.signal.addEventListener("abort", () => reject(init.signal.reason)),
      );
    }
    return Promise.resolve({ ok: answer < 400, status: answer, url });
  };
  return { fetchImpl, calls };
}

test("archive URL encodes each part of the path", () => {
  assert.equal(
    archiveFileUrl("publications/1/a b#1.txt", "https://archive.example"),
    "https://archive.example/publications/1/a%20b%231.txt",
  );
});

test("other requests pass through unchanged", async () => {
  const { fetchImpl, calls } = fakeFetch({});
  const init = { method: "POST" };
  await createFallbackFetch(fetchImpl, FALLBACKS)("https://other.example/", init);
  assert.deepEqual(calls, [["https://other.example/", init]]);
});

test("a file the gateway has comes from the gateway", async () => {
  const { fetchImpl, calls } = fakeFetch({});
  const response = await createFallbackFetch(fetchImpl, FALLBACKS)(GATEWAY);
  assert.equal(response.url, GATEWAY);
  assert.equal(calls.length, 1);
});

for (const failure of [404, "error", "hang"]) {
  test(`gateway answer "${failure}": the file comes from the archive`, async () => {
    const { fetchImpl, calls } = fakeFetch({ [GATEWAY]: failure });
    const headers = { Range: "bytes=0-383" };
    const fallbackFetch = createFallbackFetch(fetchImpl, FALLBACKS, 10);
    const response = await fallbackFetch(GATEWAY, { headers });
    assert.equal(response.url, ARCHIVE);
    assert.deepEqual(calls[1], [ARCHIVE, { headers }]);
  });
}

test("a gateway host that failed is not asked again", async () => {
  const { fetchImpl, calls } = fakeFetch({ [GATEWAY]: 404 });
  const fallbackFetch = createFallbackFetch(fetchImpl, FALLBACKS);
  await fallbackFetch(GATEWAY);
  await fallbackFetch(new URL(GATEWAY));
  assert.deepEqual(
    calls.map(([url]) => url),
    [GATEWAY, ARCHIVE, ARCHIVE],
  );
});
