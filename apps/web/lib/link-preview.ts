import type { Metadata } from "next";

/**
 * The card a messenger draws under a pasted link: a title, a line and a picture.
 *
 * A messenger asks without the shared password, so every address on this site
 * answers it with /login and every link gets the same card. That is why the
 * picture holds the site's name and nothing of the lab's.
 */
export interface PreviewImage {
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

const HOST = /^[a-z0-9.-]+(:\d+)?$/i;

/**
 * The site's own address as the reader asked for it, off the headers nginx sets.
 *
 * A messenger only takes a picture at a full address, and this repository is
 * public, so the address is read from the request rather than written here.
 * `null` where the header is missing or is no host at all.
 */
export function requestOrigin(headers: Pick<Headers, "get">): URL | null {
  const host = headers.get("host") ?? "";
  const protocol = headers.get("x-forwarded-proto") ?? "http";
  if (!HOST.test(host) || (protocol !== "http" && protocol !== "https")) return null;
  const address = `${protocol}://${host}`;
  return URL.canParse(address) ? new URL(address) : null;
}

export function linkPreview({
  title,
  description,
  image,
  origin,
}: {
  readonly title: string;
  readonly description: string;
  readonly image: PreviewImage;
  readonly origin: URL | null;
}): Pick<Metadata, "openGraph"> {
  const words = { type: "website", title, description } as const;
  if (origin === null) return { openGraph: words };
  return {
    openGraph: {
      ...words,
      images: [{ url: new URL(image.src, origin).href, width: image.width, height: image.height, alt: title }],
    },
  };
}
