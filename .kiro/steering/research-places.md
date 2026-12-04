---
inclusion: manual
---

# Research places (run with `/research-places`)

You are collecting entries for Ōma Gate Archive. Follow #[[file:.kiro/steering/place-data.md]] for every field. This file only describes the workflow.

## Input

- **Queue:** `content/_queue/places.md` has one place per line, formatted `- [ ] Place name, City, Country`.
- **Batch size:** take the first 5 unchecked lines, unless the user names a number or names specific places in the chat.

## For each place

1. **Check it is new.** Search `content/places/` for the same place under any spelling. If it already exists, mark the queue line `[x] (exists: <slug>)` and move on.
2. **Check it is allowed, before any other research.**
   1. Read `content/_guard/blocklist.json`. If the place, or anything within its radius, is on it, the place is excluded.
   2. Run these three searches and read the top results:
      - `"<place name>" suicide`
      - `"<place name>" massacre OR genocide OR atrocity`
      - `"<place name>" death <current decade>`
   3. If the place is known for suicides, mass killing, war atrocity or a recent real death, it is excluded, even if it also has folklore.
   4. If any of this is unclear, treat the place as excluded.
   5. For an excluded place, mark the line `[-] (excluded: <reason>)` and log it in `content/_queue/needs-attention.md` with what you found. Then move on. Do not write a softened version.
3. **Research.**
   - Use web search and fetch. Read at least 2 sources from different sites, and at least one reputable one.
   - Note where the coordinates came from. Prefer the Wikipedia or Wikidata coordinates of the site itself.
4. **Find 4 images on Wikimedia Commons.** For each candidate, call the Commons API to get the real licence and author:

   ```
   https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1600&titles=File:<File name>
   ```

   - Take `credit` from `extmetadata.Artist` (strip HTML) and `licence` from `extmetadata.LicenseShortName`.
   - Reject anything that isn't CC0, Public domain, CC BY or CC BY-SA.
   - Prefer the place itself (exterior, interior, a detail, the setting) over portraits of people. Never use a photo of a living private person.
   - Download the `thumburl` (1600 px) with a descriptive User-Agent, e.g.:

     ```
     curl -L -A "ŌmaGateArchive/0.1 (contact: ashish@kalvec.com)" -o public/uploads/places/<slug>/1.jpg "<thumburl>"
     ```

   - Name the files 1.jpg to 4.jpg. Use .png only if the original is a PNG.
5. **If you cannot find 4 freely licensed images, do not create the place file.** Log the place in `content/_queue/needs-attention.md` with the reason and the images you did find (file page URLs). Leave its queue line unchecked with a note `(needs images)`.
6. **Write `content/places/<slug>.json`** with `"status": "draft"`.
7. **Fix validation errors.** The validation hook runs on save. If it reports errors, fix them and save again until it passes.
8. **Mark the queue line** `[x] <slug>`.

## At the end of the batch

Reply with a short table with these columns:

- slug
- chips
- type
- sources used
- anything you were unsure about, e.g. conflicting dates, approximate coordinates or a weak second source

Do not publish anything. A human reviews drafts in Decap and publishes them.

## Guardrails you cannot change

The validator hard-blocks the following:

- any place on the blocklist or inside its radius
- banned wording (suicide, genocide, massacre and related terms)
- a legend that ties a death to a year from 1970 onward

If it reports `BLOCKED` or `HELD`, do not reword the entry to get past the check. Delete the place file and its images folder. Then log the place in needs-attention.md and mark the queue line excluded.

You cannot edit `content/_guard/`, the checker, the hooks, these steering files or CI. A hook blocks it. If a rule seems wrong, stop and tell the user.

## Never

- Invent a source, a quote, a date or an image credit.
- Use an image whose licence you did not read from the Commons API.
- Copy wording from a source into the legend.
