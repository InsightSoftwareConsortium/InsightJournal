// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2025 NumFOCUS, Inc.

import {
  createMystCollections,
  type ProjectConfig,
} from "@awesome-myst/myst-astro-collections";
import {
  readFileSync,
  existsSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { parse } from "yaml";
import { resolve, dirname, join } from "node:path";

/** cache/myst/mapping.json, written by scripts/prefetch-articles.mjs */
interface CacheMapping {
  dpidToInsightJournal: Record<string, number>;
  /** Every cached article; the dpid is null for an article DeSci does not have */
  insightJournalToDpid: Record<string, number | null>;
  lastUpdated: string;
}

// The build reads articles from this directory only; `pnpm prefetch` fills it
const cachePath = resolve(process.cwd(), "cache");
const publicDir = resolve(process.cwd(), "public");

const project: ProjectConfig = {
  // Load configuration from myst.yml
  configPath: "myst.yml",
};

/**
 * Read the list of dpids to build from myst.yml (site.options.articles).
 * Returns null when no list is given, which means all cached articles.
 */
function getArticlesFromConfig(
  projectConfig: ProjectConfig = {},
): number[] | null {
  try {
    const configPath = projectConfig.configPath
      ? resolve(projectConfig.configPath)
      : resolve(process.cwd(), "myst.yml");
    if (!existsSync(configPath)) {
      return null;
    }

    const fileContent = readFileSync(configPath, "utf-8");
    const config = parse(fileContent);

    const articles = config?.site?.options?.articles;
    if (Array.isArray(articles) && articles.length > 0) {
      const validArticles = articles.filter(
        (id: any) => typeof id === "number" && Number.isInteger(id),
      );
      return validArticles.length > 0 ? validArticles : null;
    }
    return null;
  } catch (error) {
    console.warn("Failed to read articles from myst.yml:", error);
    return null;
  }
}

// The xref and pages loaders are replaced below; only the schemas and the
// project frontmatter collection of the library are used as they are
const baseCollections = createMystCollections({ project });

/**
 * Load cache/myst/mapping.json, the list of cached articles
 */
function loadCacheMapping(): CacheMapping | null {
  const mappingPath = join(cachePath, "myst", "mapping.json");
  if (!existsSync(mappingPath)) {
    return null;
  }

  try {
    return JSON.parse(readFileSync(mappingPath, "utf-8")) as CacheMapping;
  } catch (error) {
    console.warn(`Failed to read cache mapping from ${mappingPath}:`, error);
    return null;
  }
}

/**
 * Load an article from cache/myst/<Insight Journal id>.json
 */
function loadArticleFromCache(
  insightJournalId: number,
  cachePath: string,
): any | null {
  const mystCachePath = join(cachePath, "myst", `${insightJournalId}.json`);
  if (!existsSync(mystCachePath)) {
    return null;
  }

  try {
    return JSON.parse(readFileSync(mystCachePath, "utf-8"));
  } catch (error) {
    console.warn(
      `Failed to read cache for article ${insightJournalId}:`,
      error,
    );
    return null;
  }
}

/**
 * Copy an article's cached PDF, thumbnail and downloads list to public/
 */
function copyCachedAssets(
  insightJournalId: number,
  cachePath: string,
  publicDir: string,
): void {
  // Copy PDF
  const cachedPdfPath = join(cachePath, "pdfs", `${insightJournalId}.pdf`);
  if (existsSync(cachedPdfPath)) {
    const pdfsDir = join(publicDir, "pdfs");
    if (!existsSync(pdfsDir)) {
      mkdirSync(pdfsDir, { recursive: true });
    }
    const destPdfPath = join(pdfsDir, `${insightJournalId}.pdf`);
    const pdfBuffer = readFileSync(cachedPdfPath);
    writeFileSync(destPdfPath, pdfBuffer);
    console.log(`  ✓ Copied PDF from cache`);
  }

  // Copy thumbnail
  const cachedThumbnailPath = join(
    cachePath,
    "thumbnails",
    `${insightJournalId}.jpg`,
  );
  if (existsSync(cachedThumbnailPath)) {
    const thumbnailsDir = join(publicDir, "thumbnails");
    if (!existsSync(thumbnailsDir)) {
      mkdirSync(thumbnailsDir, { recursive: true });
    }
    const destThumbnailPath = join(thumbnailsDir, `${insightJournalId}.jpg`);
    const thumbnailBuffer = readFileSync(cachedThumbnailPath);
    writeFileSync(destThumbnailPath, thumbnailBuffer);
    console.log(`  ✓ Copied thumbnail from cache`);
  }

  // Copy downloads JSON
  const cachedDownloadsPath = join(
    cachePath,
    "downloads",
    `${insightJournalId}.json`,
  );
  if (existsSync(cachedDownloadsPath)) {
    const downloadsDir = join(publicDir, "downloads");
    if (!existsSync(downloadsDir)) {
      mkdirSync(downloadsDir, { recursive: true });
    }
    const destDownloadsPath = join(downloadsDir, `${insightJournalId}.json`);
    const downloadsContent = readFileSync(cachedDownloadsPath, "utf-8");
    writeFileSync(destDownloadsPath, downloadsContent, "utf-8");
    console.log(`  ✓ Copied downloads list from cache`);
  }
}

/**
 * Pages loader: every cached article, or only those listed in myst.yml.
 * Also writes the files the site serves next to the pages: PDFs, thumbnails,
 * download lists, page JSON and the search index (public/fuse.json).
 */
const loadCachedPages = async () => {
  const mapping = loadCacheMapping();
  if (!mapping) {
    throw new Error(
      `No article cache in ${cachePath}. Run "pnpm prefetch" first.`,
    );
  }

  const only = getArticlesFromConfig(project);
  const pages = [];

  for (const [id, dpid] of Object.entries(mapping.insightJournalToDpid)) {
    if (only && (dpid === null || !only.includes(dpid))) {
      continue;
    }
    const insightJournalId = Number(id);
    const pageData = loadArticleFromCache(insightJournalId, cachePath);
    if (!pageData) {
      console.warn(
        `✗ Article ${insightJournalId} (dpid ${dpid}) is not in the cache; run "pnpm prefetch"`,
      );
      continue;
    }

    copyCachedAssets(insightJournalId, cachePath, publicDir);

    const url = `/browse/publication/${insightJournalId}`;
    const targetPath = join(publicDir, `${url.slice(1)}.json`);
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, JSON.stringify(pageData), "utf-8");

    // Rendered by the publication page; absent when the article has no reviews
    const reviewsPath = join(cachePath, "reviews", `${insightJournalId}.md`);

    pages.push({
      id: insightJournalId.toString(),
      url,
      kind: "page",
      identifier: dpid === null ? `ij-${insightJournalId}` : `dpid-${dpid}`,
      ...pageData,
      reviewsMarkdown: existsSync(reviewsPath)
        ? readFileSync(reviewsPath, "utf-8")
        : undefined,
    });
  }

  // An empty site must not be built and deployed as if it were complete
  if (pages.length === 0) {
    throw new Error(
      `No articles could be loaded from ${cachePath}. Run "pnpm prefetch".`,
    );
  }

  // Search index read by SearchDialog.astro
  writeFileSync(
    join(publicDir, "fuse.json"),
    JSON.stringify(
      pages.map(({ url, identifier, frontmatter }) => ({
        url,
        kind: "page",
        identifier,
        frontmatter: {
          title: frontmatter?.title,
          abstract: frontmatter?.abstract,
          keywords: frontmatter?.keywords,
        },
      })),
    ),
    "utf-8",
  );

  console.log(`Loaded ${pages.length} articles from the cache`);
  return pages;
};

/**
 * Xref loader: publish the article index saved by `pnpm prefetch` as
 * /myst.xref.json, instead of fetching it again during the build.
 */
const loadCachedXref = async () => {
  const xrefPath = join(cachePath, "myst.xref.json");
  if (!existsSync(xrefPath)) {
    throw new Error(`${xrefPath} not found. Run "pnpm prefetch" first.`);
  }

  const xref = JSON.parse(readFileSync(xrefPath, "utf-8"));
  mkdirSync(publicDir, { recursive: true });
  writeFileSync(
    join(publicDir, "myst.xref.json"),
    JSON.stringify(xref, null, 2),
    "utf-8",
  );
  return [{ id: "myst-xref", ...xref }];
};

const pages = { ...baseCollections.pages, loader: loadCachedPages };
// Remove schema to use default passthrough behavior
delete pages.schema;

export const collections = {
  ...baseCollections,
  mystXref: { ...baseCollections.mystXref, loader: loadCachedXref },
  pages,
};
