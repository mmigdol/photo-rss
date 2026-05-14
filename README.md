# Photo RSS

Static photo RSS feed for GitHub Pages.

## Setup

1. Put image files in `photos/`.
2. Edit `site.config.json`:
   - `baseUrl`: your GitHub Pages URL, for example `https://USERNAME.github.io/photo-rss`
   - `title`, `description`, and `author`
3. Optionally add titles/descriptions in `photos/photos.json`.
4. Generate the site files:

```sh
npm run build
```

5. Commit and push. In GitHub, enable Pages for the repository root on your default branch.

Your feed will be available at:

```text
https://mmigdol.github.io/photo-rss/feed.xml
```

The random slideshow will be available at:

```text
https://mmigdol.github.io/photo-rss/slideshow.html
```

For local viewing:

```sh
npm run serve
```

## Photo Metadata

`photos/photos.json` is optional. Keys are photo file names:

```json
{
  "example.jpg": {
    "title": "Example photo",
    "description": "A short caption",
    "date": "2026-05-13T00:00:00-07:00"
  }
}
```

If metadata is missing, the generator uses the file name as the title and the file modified time as the publish date.
