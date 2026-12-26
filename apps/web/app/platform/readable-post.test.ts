import { describe, expect, it } from "vitest";
import { readablePost } from "./readable-post";
const bundle = {format:"eic-share",version:1,exportedAt:"2026-12-11T12:00:00.000Z",author:{id:"author",handle:"reader"},likes:[],posts:[{id:"post",type:"listing",title:"<script>alert(1)</script>",category:"general",priceCents:1250,description:"Hello & goodbye\nSecond line",createdAt:"2026-12-11T12:00:00.000Z",likes:0,media:[{mime:"image/png",data:"YWJj"}],thumb:null}]};
describe("readable post", () => {
 it("renders escaped text, listing details and embedded photos without bundle metadata", () => {
 const {html,text}=readablePost(JSON.stringify(bundle));
 expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
 expect(html).not.toContain("<script>");
 expect(html).toContain("Hello &amp; goodbye\nSecond line");
 expect(html).toContain("$12.50");
 expect(html).toContain("data:image/png;base64,YWJj");
 expect(html).not.toContain("exportedAt");
 expect(text).toContain("Hello & goodbye\nSecond line");
 expect(text).not.toContain("YWJj");
 });
 it("rejects executable media types", () => {
 const unsafe=structuredClone(bundle); unsafe.posts[0].media[0].mime="image/svg+xml";
 expect(()=>readablePost(JSON.stringify(unsafe))).toThrow();
 });
 it("omits malformed image data and handles text-only posts", () => {
 const plain=structuredClone(bundle); plain.posts[0].media=[];
 expect(readablePost(JSON.stringify(plain)).html).not.toContain("<img");
 bundle.posts[0].media[0].data=String.fromCharCode(34)+" onerror=alert(1)";
 expect(readablePost(JSON.stringify(bundle)).html).not.toContain("onerror");
 });
});
