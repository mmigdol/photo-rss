import { promises as fs } from "node:fs";
import path from "node:path";

const root = process.cwd();
const photosDir = path.join(root, "photos");
const metadataPath = path.join(photosDir, "photos.json");
const itemsPath = process.argv[2] || "/tmp/google-photos-items-normalized.json";

const extensionByType = {
  "image/avif": ".avif",
  "image/gif": ".gif",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
};

function decodeHtmlEscapes(value) {
  return value
    .replaceAll("\\u003d", "=")
    .replaceAll("\\u0026", "&")
    .replaceAll("\\u003c", "<")
    .replaceAll("\\u003e", ">")
    .replaceAll("\\/", "/");
}

function slug(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function parseAria(aria) {
  const match = aria.match(/^(Photo|Video) - (Portrait|Landscape) - (.+)$/);
  if (!match) {
    return {
      kind: "Photo",
      orientation: "",
      title: aria || "Photo",
      date: null
    };
  }

  const [, kind, orientation, dateText] = match;
  const date = new Date(dateText.replace(/\u202f/g, " "));

  return {
    kind,
    orientation,
    title: `${orientation} - ${dateText}`,
    date: Number.isNaN(date.getTime()) ? null : date
  };
}

function photoIdFromUrl(url) {
  const match = url.match(/\/photo\/([^?]+)/);
  return match ? match[1] : slug(url);
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 photo-rss-importer"
    }
  });

  if (!response.ok) {
    throw new Error(`GET ${url} failed with ${response.status}`);
  }

  return response.text();
}

function findOriginalImageUrl(html) {
  const decoded = decodeHtmlEscapes(html);
  const urls = [...decoded.matchAll(/https:\/\/lh3\.googleusercontent\.com\/[^"'<>\\\s]+/g)]
    .map((match) => match[0])
    .filter((url) => url.includes("/pw/"));

  const cleanUrls = [...new Set(urls.map((url) => url.replace(/=s\d+[^"'<>\\\s]*/, "")))];
  if (!cleanUrls.length) return null;

  return `${cleanUrls[0]}=s0`;
}

async function downloadPhoto(url, destinationBase) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 photo-rss-importer"
    }
  });

  if (!response.ok) {
    throw new Error(`GET ${url} failed with ${response.status}`);
  }

  const contentType = response.headers.get("content-type")?.split(";")[0].toLowerCase() || "";
  const extension = extensionByType[contentType] || ".jpg";
  const destination = `${destinationBase}${extension}`;
  const bytes = new Uint8Array(await response.arrayBuffer());

  await fs.writeFile(destination, bytes);

  return {
    fileName: path.basename(destination),
    size: bytes.byteLength,
    contentType
  };
}

const items = (await readJson(itemsPath, [])).filter((item) => item.aria?.startsWith("Photo"));
const metadata = await readJson(metadataPath, {});

await fs.mkdir(photosDir, { recursive: true });

let imported = 0;
let skipped = 0;

for (const [index, item] of items.entries()) {
  const parsed = parseAria(item.aria);
  const photoId = photoIdFromUrl(item.href);
  const datePrefix = parsed.date ? parsed.date.toISOString().replaceAll(/[:.]/g, "-") : String(index + 1).padStart(3, "0");
  const baseName = `${datePrefix}-${slug(photoId)}`;
  const destinationBase = path.join(photosDir, baseName);
  const existingFile = (await fs.readdir(photosDir)).find((file) => file.startsWith(`${baseName}.`));

  if (existingFile) {
    skipped += 1;
    metadata[existingFile] = {
      title: parsed.title,
      description: `Imported from Google Photos. ${parsed.orientation}`.trim(),
      date: parsed.date?.toISOString(),
      sourceUrl: item.href
    };
    continue;
  }

  process.stdout.write(`[${index + 1}/${items.length}] Resolving ${item.aria}... `);
  const html = await fetchText(item.href);
  const imageUrl = findOriginalImageUrl(html);
  if (!imageUrl) {
    console.log("no image URL found");
    skipped += 1;
    continue;
  }

  const downloaded = await downloadPhoto(imageUrl, destinationBase);
  metadata[downloaded.fileName] = {
    title: parsed.title,
    description: `Imported from Google Photos. ${parsed.orientation}`.trim(),
    date: parsed.date?.toISOString(),
    sourceUrl: item.href,
    sourceImageUrl: imageUrl
  };

  imported += 1;
  console.log(`${downloaded.fileName} (${downloaded.size} bytes)`);
}

await fs.writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
console.log(`Imported ${imported} photo(s), skipped ${skipped}.`);
