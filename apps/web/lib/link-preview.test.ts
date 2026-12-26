import { describe, expect, it } from "vitest";
import { linkPreview, requestOrigin } from "@/lib/link-preview";
import { config } from "@/proxy";

const IMAGE = { src: "/_next/static/media/link-preview.0abc.png", width: 1200, height: 630 };
const WORDS = { title: "Site", description: "What it holds" };

const origin = (sent: Record<string, string>) => requestOrigin(new Headers(sent))?.origin ?? null;

describe("the address a preview picture is given under", () => {
  it("is the one the reader typed, which nginx passes on", () => {
    expect(origin({ host: "fab.test", "x-forwarded-proto": "https" })).toBe("https://fab.test");
  });

  it("is plain http on a server asked directly", () => {
    expect(origin({ host: "127.0.0.1:8095" })).toBe("http://127.0.0.1:8095");
  });

  it("is nothing where the header is missing or is not a host", () => {
    expect(origin({})).toBeNull();
    for (const host of ["fab.test/elsewhere", "someone@fab.test", "fab test", "fab.test:port", ""]) {
      expect(origin({ host }), host).toBeNull();
    }
    expect(origin({ host: "fab.test", "x-forwarded-proto": "javascript" })).toBeNull();
  });
});

describe("what a messenger reads off a link", () => {
  it("is the title, the description and one picture at a full address", () => {
    const preview = linkPreview({ ...WORDS, image: IMAGE, origin: new URL("https://fab.test") });
    expect(preview.openGraph).toMatchObject({
      type: "website",
      ...WORDS,
      images: [{ url: `https://fab.test${IMAGE.src}`, width: 1200, height: 630, alt: "Site" }],
    });
  });

  it("keeps the words and leaves the picture out when the address is unknown", () => {
    const preview = linkPreview({ ...WORDS, image: IMAGE, origin: null });
    expect(preview.openGraph).toMatchObject(WORDS);
    expect(preview.openGraph).not.toHaveProperty("images");
  });

  it("is a picture the shared password does not stand in front of", () => {
    const asked = new RegExp(`^${config.matcher[0]}$`);
    expect(asked.test("/chips/4")).toBe(true);
    expect(asked.test(IMAGE.src)).toBe(false);
  });
});
