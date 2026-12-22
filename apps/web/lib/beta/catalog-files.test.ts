import { describe, expect, it } from "vitest";
import {
  CATALOG_IMAGE_TYPES,
  MAX_CATALOG_IMAGE_BYTES,
  hasImageExtension,
  readImage,
  sniffImageType,
} from "./catalog-files";

/**
 * The guard on the one upload the process manager has.
 *
 * What the bytes are has to be decided from the bytes, because the extension is
 * what somebody typed and the content type is what their client claimed. The
 * sniffed answer is also what the download route puts in its header, so a hole
 * here is a hole in what this site serves back to every signed-in reader.
 */

function withHeader(header: number[], length = 64): Buffer {
  const bytes = Buffer.alloc(length);
  Buffer.from(header).copy(bytes);
  return bytes;
}

const PNG = withHeader([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = withHeader([0xff, 0xd8, 0xff, 0xe0]);

function webp(): Buffer {
  const bytes = Buffer.alloc(64);
  bytes.write("RIFF", 0, "latin1");
  bytes.write("WEBP", 8, "latin1");
  return bytes;
}

describe("what the bytes actually are", () => {
  it("reads each format this surface serves from its own leading bytes", () => {
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(sniffImageType(JPEG)).toBe("image/jpeg");
    expect(sniffImageType(webp())).toBe("image/webp");
  });

  /**
   * The format this module exists to keep out. An SVG served inline runs script
   * in this site's own origin, and the route serves inline because an <img> is
   * the point.
   */
  it("reads an SVG as nothing, whatever it is called", () => {
    expect(sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(readImage("curve.svg", Buffer.from("<svg></svg>")).kind).toBe("refused");
    expect(readImage("curve.png", Buffer.from('<svg onload="alert(1)"></svg>'))).toEqual({
      kind: "refused",
      reason: "not_an_image",
    });
  });

  it("reads HTML and an empty file as nothing", () => {
    expect(sniffImageType(Buffer.from("<!doctype html><script>alert(1)</script>"))).toBeNull();
    expect(sniffImageType(Buffer.alloc(0))).toBeNull();
  });

  it("needs the whole PNG signature, not its first byte", () => {
    expect(sniffImageType(Buffer.from([0x89, 0x50]))).toBeNull();
  });
});

describe("what the upload accepts", () => {
  it("takes each format under the cap, named to match", () => {
    expect(readImage("curve.png", PNG)).toEqual({ kind: "image", contentType: "image/png" });
    expect(readImage("curve.JPG", JPEG)).toEqual({ kind: "image", contentType: "image/jpeg" });
    expect(readImage("curve.jpeg", JPEG)).toEqual({ kind: "image", contentType: "image/jpeg" });
    expect(readImage("curve.webp", webp())).toEqual({ kind: "image", contentType: "image/webp" });
  });

  /**
   * The third rule neither half states alone. A PNG uploaded as `curve.webp` is
   * usually somebody's mistake; it is also the shape of the attempt that stores
   * one thing to have it served as another.
   */
  it("refuses a file whose name disagrees with its bytes", () => {
    expect(readImage("curve.webp", PNG)).toEqual({ kind: "refused", reason: "mismatched" });
    expect(readImage("curve.png", JPEG)).toEqual({ kind: "refused", reason: "mismatched" });
  });

  it("refuses an empty file and one over the cap", () => {
    expect(readImage("curve.png", Buffer.alloc(0))).toEqual({ kind: "refused", reason: "empty" });

    const huge = Buffer.alloc(MAX_CATALOG_IMAGE_BYTES + 1);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(huge);
    expect(readImage("curve.png", huge)).toEqual({ kind: "refused", reason: "too_large" });
  });

  it("takes a file exactly at the cap, so the boundary is not off by one", () => {
    const atCap = Buffer.alloc(MAX_CATALOG_IMAGE_BYTES);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(atCap);
    expect(readImage("curve.png", atCap).kind).toBe("image");
  });

  it("refuses an extension this surface does not serve, before it reads a byte", () => {
    expect(hasImageExtension("curve.svg")).toBe(false);
    expect(hasImageExtension("curve.gds")).toBe(false);
    expect(hasImageExtension("curve")).toBe(false);
    expect(hasImageExtension("curve.png.svg")).toBe(false);
    expect(hasImageExtension("curve.PNG")).toBe(true);
  });

  it("serves only the three formats 0017's CHECK pins", () => {
    expect([...CATALOG_IMAGE_TYPES]).toEqual(["image/png", "image/jpeg", "image/webp"]);
  });
});
