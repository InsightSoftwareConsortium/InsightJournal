// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 NumFOCUS, Inc.

import assert from "node:assert/strict";
import { test } from "node:test";

import { createFetchFirst } from "./fetch-first.mjs";

const GATEWAY = "https://gateway.example/ipfs/cid";
const ARCHIVE = "https://archive.example/file";

/** Fetchers that record their calls; `bodies` maps a URL to its content, a missing URL fails */
function fakeFetchers(bodies) {
  const calls = [];
  const fetchFrom = (kind) => async (url) => {
    calls.push(`${kind} ${url}`);
    if (!(url in bodies)) {
      throw new Error(`no ${url}`);
    }
    return new Response(bodies[url]);
  };
  return { calls, once: fetchFrom("once"), retry: fetchFrom("retry") };
}

test("uses the first source when it has the file", async () => {
  const { calls, ...fetchers } = fakeFetchers({ [GATEWAY]: "a", [ARCHIVE]: "b" });
  const content = await createFetchFirst(fetchers)([GATEWAY, ARCHIVE]);
  assert.equal(content.toString(), "a");
  assert.deepEqual(calls, [`once ${GATEWAY}`]);
});

test("falls back to the next source, which is fetched with retries", async () => {
  const { calls, ...fetchers } = fakeFetchers({ [ARCHIVE]: "b" });
  const content = await createFetchFirst(fetchers)([GATEWAY, undefined, ARCHIVE]);
  assert.equal(content.toString(), "b");
  assert.deepEqual(calls, [`once ${GATEWAY}`, `retry ${ARCHIVE}`]);
});

test("treats an empty file as a failed source", async () => {
  const { ...fetchers } = fakeFetchers({ [GATEWAY]: "", [ARCHIVE]: "b" });
  const content = await createFetchFirst(fetchers)([GATEWAY, ARCHIVE]);
  assert.equal(content.toString(), "b");
});

test("skips a host after it failed several times in a row", async () => {
  const { calls, ...fetchers } = fakeFetchers({ [ARCHIVE]: "b" });
  const skipped = [];
  const fetchFirst = createFetchFirst({
    ...fetchers,
    maxFailures: 2,
    onSkip: (host) => skipped.push(host),
  });
  for (let i = 0; i < 4; i++) {
    await fetchFirst([GATEWAY, ARCHIVE]);
  }
  assert.equal(calls.filter((call) => call.includes(GATEWAY)).length, 2);
  assert.equal(calls.filter((call) => call.includes(ARCHIVE)).length, 4);
  assert.deepEqual(skipped, ["gateway.example"]);
});

test("a success resets the failure count of its host", async () => {
  const bodies = { [ARCHIVE]: "b" };
  const { calls, ...fetchers } = fakeFetchers(bodies);
  const fetchFirst = createFetchFirst({ ...fetchers, maxFailures: 2 });
  await fetchFirst([GATEWAY, ARCHIVE]); // gateway fails once
  bodies[GATEWAY] = "a";
  await fetchFirst([GATEWAY, ARCHIVE]); // gateway works again
  delete bodies[GATEWAY];
  await fetchFirst([GATEWAY, ARCHIVE]); // fails once more: one in a row, not two
  await fetchFirst([GATEWAY, ARCHIVE]);
  assert.equal(calls.filter((call) => call.includes(GATEWAY)).length, 4);
});

test("never skips the last source and rejects when no source has the file", async () => {
  const { calls, ...fetchers } = fakeFetchers({});
  const fetchFirst = createFetchFirst({ ...fetchers, maxFailures: 1 });
  for (let i = 0; i < 3; i++) {
    await assert.rejects(fetchFirst([GATEWAY, ARCHIVE]), /no https:\/\/archive/);
  }
  assert.equal(calls.filter((call) => call.includes(ARCHIVE)).length, 3);
  await assert.rejects(fetchFirst([undefined]), /No source/);
});
