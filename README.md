The Insight Journal
-------------------

The [Insight Journal](https://insight-journal.org/) is an Open Access on-line publication covering the domain of medical and scientific image processing and visualization.

The unique characteristics of the Insight Journal include:

- Open-access to articles, data, code, and reviews
- Open peer-review that invites discussion between reviewers and authors
- Support for continuous revision of articles, code, and reviews
- Sustainable, reproducible research via Web3 technologies and the principles of verifiability, decentralization, and incentive engineering

## Development

### Prerequisites

- Node.js 22+
- pnpm

### Installation

```bash
pnpm install
```

### Build Commands

| Command | Description |
|---------|-------------|
| `pnpm run dev` | Start development server (needs a prefetched cache) |
| `pnpm run build` | Build site from the cache, without network access |
| `pnpm run build:full` | Prefetch all articles then build (recommended for production) |
| `pnpm run preview` | Preview production build |
| `pnpm test` | Run the tests of the prefetch helpers |

Netlify builds the production site and the deploy previews with the settings in `netlify.toml`.

### Prefetch System

The site is built from a local cache only. `pnpm run prefetch` downloads the articles into the cache; `dev` and `build` read the cache and stop with an error if it is empty.

Where the prefetch gets its data:

- **Article list and articles** come from the [journal archive](https://huggingface.co/datasets/InsightSoftwareConsortium/InsightJournal) on Hugging Face. If the archive cannot be reached, they come from the DeSci network (dpid.org) instead.
- **Files** of an article (manuscript, cover, reviews) are requested from their IPFS gateway first, by content id, and taken from the archive when the gateway does not have them. A gateway that fails three times in a row is skipped for the rest of the run.
- An article with a file missing counts as failed: it is not added to the cache, and the prefetch exits with an error, so `build:full` never builds an incomplete site.

A publication page works the same way in the browser: its file browser, viewers and downloads request a file from its IPFS gateway and, when the gateway fails or does not start answering within five seconds, from the archive (`src/lib/archive.mjs`).

Set `ARCHIVE_URL` for the prefetch and the build to use a copy of the archive, for example a local checkout served over HTTP. A copy the pages fall back to must allow cross-origin requests.

```bash
# Prefetch all articles (skips already cached)
pnpm run prefetch

# Force re-fetch all articles
pnpm run prefetch:force

# Verbose output with detailed logging
pnpm run prefetch:verbose
```

**Cache location:** `./cache/`
- `cache/myst.xref.json` - Article list, published as `/myst.xref.json`
- `cache/myst/<id>.json` - Article JSON data, named by Insight Journal id
- `cache/myst/mapping.json` - dpid ↔ Insight Journal id of every cached article, and the source they came from; the site is built from the articles listed here
- `cache/pdfs/` - PDF files
- `cache/downloads/` - Download manifests
- `cache/thumbnails/` - Article thumbnails
- `cache/reviews/` - Reviews, rendered into the article pages

A cache written before `mapping.json` existed (articles named `cache/myst/<dpid>.json`) is not converted: the next prefetch downloads the article data again and leaves the old files in place. Delete `cache/` for a clean start.

The search index (`/fuse.json`: title, abstract and keywords of every article) is generated from the cache at build time.

The prefetch script includes:
- Exponential backoff with jitter (1s → 30s max)
- Up to 5 retries per request
- Detailed error codes (E100-E999) for debugging
- Concurrent fetching (4 parallel requests)

### Dependency Notes

`package.json` pins the pnpm version in `packageManager`; pnpm, GitHub Actions and Netlify all install that version. pnpm's settings are in `pnpm-workspace.yaml`:

- `overrides` forces katex to v0.16.27 or later, to fix an ESM compatibility issue with the older version bundled in myst-transforms.
- `overrides` keeps one copy of astro, myst-astro-collections and sharp, because the theme pins older versions of them.
- `overrides` removes `@itk-wasm/dam`, a command-line download helper that the site never runs. Its `decompress` dependency has security advisories and no fixed version.
- `allowBuilds` lists the packages that may run install scripts.
