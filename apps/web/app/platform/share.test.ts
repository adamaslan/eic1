import { afterEach, expect, it, vi } from "vitest";
import { sharePostFile } from "./share";
import { downloadTextFile } from "./download";

vi.mock("./readable-post", () => ({ readablePost: () => ({ html: "<h1>Post</h1>", text: "Post" }) }));
vi.mock("./download", () => ({ downloadTextFile: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("shares an HTML file through the native sheet", async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { canShare: () => true, share });
  expect(await sharePostFile("post.json", "Post", "bundle")).toBe("shared");
  const file = share.mock.calls[0][0].files[0] as File;
  expect(file.name).toBe("post.html");
  expect(file.type).toBe("text/html;charset=utf-8");
  expect(await file.text()).toBe("<h1>Post</h1>");
});

it("copies readable text rather than HTML source", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  expect(await sharePostFile("post.json", "Post", "bundle")).toBe("copied");
  expect(writeText).toHaveBeenCalledWith("Post");
});

it("downloads HTML when neither sharing nor copying is available", async () => {
  vi.stubGlobal("navigator", {});
  expect(await sharePostFile("post.json", "Post", "bundle")).toBe("downloaded");
  expect(downloadTextFile).toHaveBeenCalledWith("post.html", "<h1>Post</h1>", "text/html;charset=utf-8");
});

it("preserves the exact importable JSON when explicitly selected", async () => {
  vi.stubGlobal("navigator", {});
  await sharePostFile("post.json", "Post", "signed bundle", "json");
  expect(downloadTextFile).toHaveBeenCalledWith("post.json", "signed bundle", "application/json");
});

it("does not copy or download after native cancellation", async () => {
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { canShare: () => true, share: vi.fn().mockRejectedValue(new DOMException("Cancelled", "AbortError")), clipboard: { writeText } });
  expect(await sharePostFile("post.json", "Post", "bundle")).toBe("cancelled");
  expect(writeText).not.toHaveBeenCalled();
  expect(downloadTextFile).not.toHaveBeenCalled();
});
