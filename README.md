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

### Prefetch System

The site is built from a local cache only. `pnpm run prefetch` downloads the articles from the DeSci network into the cache; `dev` and `build` read the cache and stop with an error if it is empty.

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
- `cache/myst/mapping.json` - dpid ↔ Insight Journal id of every cached article; the site is built from the articles listed here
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

The `pnpm.overrides` in `package.json` forces katex to v0.16.27 to fix an ESM compatibility issue with the older version bundled in myst-transforms.
