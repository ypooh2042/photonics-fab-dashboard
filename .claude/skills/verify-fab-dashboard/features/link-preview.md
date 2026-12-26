# Link preview

The card a messenger draws when a link to the site is pasted: `og:title`, `og:description` and `og:image`, set in `app/layout.tsx` from `lib/link-preview.ts`.

A messenger holds no cookie, so every address sends it to `/login` and every link gets the same card. Ask the way it does, with no jar and with the host and scheme nginx would pass. `/login` is asked directly, since a followed redirect would carry the made-up host:

```
UA='facebookexternalhit/1.1; kakaotalk-scrap/1.0'
curl -s -A "$UA" -H 'Host: fab.test' -H 'X-Forwarded-Proto: https' "$BASE/login?next=%2Fchips" | grep -oE '<meta (property|name)="(og|twitter):[^>]*>'
```

- `og:image` is `https://fab.test/_next/static/media/link-preview.<hash>.png`. The same path under `$BASE`, still with no jar, answers 200 `image/png`. A redirect there means the picture is behind the shared password and no card shows it.
- With the `lang=en` cookie the description is the English one. A messenger always gets the Korean.
- The tags must be inside `<head>`. Next streams them into the body for a browser and only keeps them in the head for the bots it knows, `facebookexternalhit` among them.
- A messenger keeps a card it has read. After a change, an old card says nothing about the site.
