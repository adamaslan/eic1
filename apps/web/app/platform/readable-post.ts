import { formatPrice } from "@veil/core";
import { parseShareBundle } from "@veil/features";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);

/** A standalone document: photos stay in the file and no app or network is needed. */
export function readablePost(bundleText: string): { html: string; text: string } {
  const bundle = parseShareBundle(bundleText);
  const text = bundle.posts.map((post) => [
    post.title, `By @${bundle.author.handle}`, post.createdAt.slice(0, 10),
    post.type === "listing" ? `${post.category} · ${formatPrice(post.priceCents)}` : "Photo post", post.description,
  ].join("\n\n")).join("\n\n---\n\n");
  const articles = bundle.posts.map((post) => {
    const photos = post.media.map((media) => {
      // Only allow inert image data, even if a malformed bundle reaches this formatter.
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(media.data)) return "";
      return `<img src="data:${media.mime};base64,${media.data}" alt="${escapeHtml(post.title)}">`;
    }).join("\n");
    return `<article><h1>${escapeHtml(post.title)}</h1>
<p>By @${escapeHtml(bundle.author.handle)} · ${post.createdAt.slice(0, 10)}</p>
${post.type === "listing" ? `<p>${escapeHtml(post.category)} · ${escapeHtml(formatPrice(post.priceCents))}</p>` : ""}
<p class="description">${escapeHtml(post.description)}</p>${photos}</article>`;
  }).join("\n");
  return { text, html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(bundle.posts[0]?.title ?? "Shared post")} — Everybody is Cool</title>
<style>body{font:18px/1.6 system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 20px;color:#222;background:#fff}h1{line-height:1.2;overflow-wrap:anywhere}.description{white-space:pre-wrap;overflow-wrap:anywhere}img{display:block;max-width:100%;height:auto;margin:20px 0}footer{font-size:14px;color:#555}</style>
</head><body>${articles}<footer>Shared from Everybody is Cool</footer></body></html>` };
}
