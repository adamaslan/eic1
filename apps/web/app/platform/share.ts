import { readablePost } from "./readable-post";

export type ShareOutcome = "shared" | "copied" | "downloaded" | "cancelled";

/**
 * Shares a readable document, with plain text for clipboard fallback.
 * JSON is an explicit advanced option for importing into another vault.
 */
export async function sharePostFile(filename: string, title: string, text: string, format: "html" | "json" = "html"): Promise<ShareOutcome> {
  const readable = format === "html" ? readablePost(text) : null;
  const contents = readable?.html ?? text;
  const mime = readable ? "text/html;charset=utf-8" : "application/json";
  const outputName = readable ? filename.replace(/\.json$/, ".html") : filename;
  const file = new File([contents], outputName, { type: mime });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(readable?.text ?? text);
    return "copied";
  } catch {
    const { downloadTextFile } = await import("./download");
    downloadTextFile(outputName, contents, mime);
    return "downloaded";
  }
}
