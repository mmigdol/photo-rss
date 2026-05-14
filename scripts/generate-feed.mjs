import { promises as fs } from "node:fs";
import path from "node:path";

const root = process.cwd();
const photosDir = path.join(root, "photos");
const configPath = path.join(root, "site.config.json");
const metadataPath = path.join(photosDir, "photos.json");
const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif"]);

const mimeTypes = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif"
};

function xmlEscape(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function htmlEscape(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function urlJoin(base, ...parts) {
  const trimmedBase = base.replace(/\/+$/, "");
  const cleanParts = parts.map((part) => encodeURIComponent(part).replaceAll("%2F", "/"));
  return [trimmedBase, ...cleanParts].join("/");
}

function forceHttp(url) {
  return String(url || "").replace(/^https:\/\//i, "http://");
}

function titleFromFilename(fileName) {
  return path
    .basename(fileName, path.extname(fileName))
    .replaceAll(/[-_]+/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

const config = await readJson(configPath, {});
const metadata = await readJson(metadataPath, {});

if (!config.baseUrl || config.baseUrl.includes("USERNAME.github.io")) {
  console.warn("Update site.config.json baseUrl before publishing the feed.");
}

const files = await fs.readdir(photosDir);
const photos = [];

for (const fileName of files) {
  const extension = path.extname(fileName).toLowerCase();
  if (!imageExtensions.has(extension)) continue;

  const filePath = path.join(photosDir, fileName);
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) continue;

  const item = metadata[fileName] ?? {};
  const publishedAt = item.date ? new Date(item.date) : stat.mtime;
  const url = urlJoin(config.baseUrl, "photos", fileName);

  photos.push({
    fileName,
    title: item.title || titleFromFilename(fileName),
    description: item.description || "",
    publishedAt,
    url,
    mimeType: mimeTypes[extension],
    size: stat.size
  });
}

photos.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());

const limitedPhotos = photos.slice(0, Number(config.limit ?? 50));
const now = new Date();
const siteTitle = config.title || "Photo RSS";
const siteDescription = config.description || "A static photo feed.";
const siteUrl = forceHttp(config.baseUrl);
const feedUrl = urlJoin(siteUrl, "feed.xml");

const rssItems = limitedPhotos
  .map((photo) => {
    const descriptionHtml = `<p>${htmlEscape(photo.description)}</p><p><img src="${htmlEscape(photo.url)}" alt="${htmlEscape(photo.title)}"></p>`;

    return `    <item>
      <title>${xmlEscape(photo.title)}</title>
      <link>${xmlEscape(photo.url)}</link>
      <guid isPermaLink="true">${xmlEscape(photo.url)}</guid>
      <pubDate>${photo.publishedAt.toUTCString()}</pubDate>
      <description>${xmlEscape(photo.description || photo.title)}</description>
      <content:encoded><![CDATA[${descriptionHtml}]]></content:encoded>
      <enclosure url="${xmlEscape(photo.url)}" length="${photo.size}" type="${photo.mimeType}" />
      <media:content url="${xmlEscape(photo.url)}" medium="image" type="${photo.mimeType}" fileSize="${photo.size}" />
      <media:title>${xmlEscape(photo.title)}</media:title>
      <media:description>${xmlEscape(photo.description || photo.title)}</media:description>
    </item>`;
  })
  .join("\n");

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:content="http://purl.org/rss/1.0/modules/content/"
  xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${xmlEscape(siteTitle)}</title>
    <link>${xmlEscape(siteUrl)}</link>
    <description>${xmlEscape(siteDescription)}</description>
    <language>${xmlEscape(config.language || "en-us")}</language>
    <lastBuildDate>${now.toUTCString()}</lastBuildDate>
    <generator>photo-rss static generator</generator>
    <atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="${xmlEscape(feedUrl)}" rel="self" type="application/rss+xml" />
${rssItems}
  </channel>
</rss>
`;

const galleryItems = limitedPhotos
  .map(
    (photo) => `        <figure>
          <a href="${htmlEscape(photo.url)}"><img src="${htmlEscape(photo.url)}" alt="${htmlEscape(photo.title)}" loading="lazy"></a>
          <figcaption>
            <strong>${htmlEscape(photo.title)}</strong>
            ${photo.description ? `<span>${htmlEscape(photo.description)}</span>` : ""}
          </figcaption>
        </figure>`
  )
  .join("\n");

const html = `<!doctype html>
<html lang="${htmlEscape((config.language || "en").split("-")[0])}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${htmlEscape(siteTitle)}</title>
    <meta name="description" content="${htmlEscape(siteDescription)}">
    <link rel="alternate" type="application/rss+xml" title="${htmlEscape(siteTitle)}" href="feed.xml">
    <style>
      :root {
        color-scheme: light dark;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }

      body {
        margin: 0;
        background: Canvas;
        color: CanvasText;
      }

      main {
        width: min(1120px, calc(100% - 32px));
        margin: 0 auto;
        padding: 40px 0;
      }

      header {
        display: flex;
        align-items: end;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 28px;
      }

      h1 {
        margin: 0 0 6px;
        font-size: clamp(2rem, 5vw, 4rem);
        line-height: 1;
      }

      p {
        margin: 0;
        max-width: 60ch;
        color: color-mix(in srgb, CanvasText 72%, Canvas);
      }

      a {
        color: LinkText;
      }

      .feed-link {
        display: flex;
        gap: 12px;
        white-space: nowrap;
      }

      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
        gap: 18px;
      }

      figure {
        margin: 0;
      }

      img {
        display: block;
        width: 100%;
        aspect-ratio: 4 / 3;
        object-fit: cover;
        border-radius: 6px;
        background: color-mix(in srgb, CanvasText 8%, Canvas);
      }

      figcaption {
        display: grid;
        gap: 2px;
        padding: 8px 0 0;
        font-size: 0.95rem;
      }

      figcaption span {
        color: color-mix(in srgb, CanvasText 68%, Canvas);
      }

      .empty {
        padding: 32px 0;
        border-top: 1px solid color-mix(in srgb, CanvasText 18%, Canvas);
        color: color-mix(in srgb, CanvasText 72%, Canvas);
      }

      @media (max-width: 640px) {
        header {
          display: block;
        }

        .feed-link {
          display: flex;
          flex-wrap: wrap;
          margin-top: 14px;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <header>
        <div>
          <h1>${htmlEscape(siteTitle)}</h1>
          <p>${htmlEscape(siteDescription)}</p>
        </div>
        <nav class="feed-link" aria-label="Site links">
          <a href="slideshow.html">Slideshow</a>
          <a href="feed.xml">RSS feed</a>
        </nav>
      </header>
      ${
        galleryItems
          ? `<section class="grid" aria-label="Photos">
${galleryItems}
      </section>`
          : `<p class="empty">Add image files to the photos folder, then run npm run build.</p>`
      }
    </main>
  </body>
</html>
`;

await fs.writeFile(path.join(root, "feed.xml"), rss);
await fs.writeFile(path.join(root, "index.html"), html);

console.log(`Generated feed.xml and index.html with ${limitedPhotos.length} photo(s).`);
