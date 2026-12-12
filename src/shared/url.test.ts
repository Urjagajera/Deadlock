import { describe, expect, it } from "vitest";
import { urlKey } from "./url.ts";

describe("urlKey", () => {
  it("treats small differences as the same page", () => {
    const k = urlKey("https://www.netlify.com/unwrapped/");
    expect(urlKey("http://netlify.com/unwrapped")).toBe(k);
    expect(urlKey("https://WWW.Netlify.com/unwrapped/#dates")).toBe(k);
    expect(urlKey("https://www.netlify.com/unwrapped/?utm_source=x&utm_medium=y")).toBe(k);
  });

  it("keeps real differences apart", () => {
    expect(urlKey("https://netlify.com/unwrapped/rules")).not.toBe(urlKey("https://netlify.com/unwrapped"));
    expect(urlKey("https://example.com/h?id=1")).not.toBe(urlKey("https://example.com/h?id=2"));
  });

  it("rejects non-links", () => {
    expect(urlKey("not a url")).toBeNull();
    expect(urlKey("javascript:alert(1)")).toBeNull();
    expect(urlKey("")).toBeNull();
  });
});
