---
inclusion: fileMatch
fileMatchPattern: ["content/places/**", "content/_queue/**", "public/uploads/places/**"]
---

# Place data rules (Ōma Gate Archive)

Every haunted place is one JSON file at `content/places/<slug>.json`. Its images live in `public/uploads/places/<slug>/`. Decap CMS edits the same files, so field names must match `public/admin/config.yml` exactly. `scripts/validate-places.mjs` checks every rule marked **(checked)**. A hook runs it after each save. If it reports errors, fix the file before doing anything else.

## File shape

```json
{
  "name": "Example Castle",
  "slug": "example-castle",
  "country": "Scotland",
  "region": "Angus",
  "city": "Glamis",
  "lat": 56.6050,
  "lng": -3.0010,
  "status": "draft",
  "legend": "60 to 100 words…",
  "images": [
    {
      "src": "/uploads/places/example-castle/1.jpg",
      "alt": "Stone tower at dusk seen from the south lawn",
      "credit": "Jane Doe",
      "licence": "CC BY-SA 4.0",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Example.jpg"
    }
  ],
  "chips": ["Apparition", "Curse"],
  "type": "castle",
  "era": "15th century",
  "phenomena": ["apparition", "footsteps"],
  "openToVisitors": "yes",
  "visiting": "Guided tours run April to October; the crypt is closed to the public.",
  "sources": [
    { "title": "Example Castle – Wikipedia", "url": "https://en.wikipedia.org/wiki/Example_Castle" },
    { "title": "Example Castle official site", "url": "https://www.example-castle.co.uk/history" }
  ],
  "namedFigure": "The Grey Lady",
  "tags": ["royal", "secret room"]
}
```

`namedFigure` and `tags` are optional. All other fields are required. No other keys are allowed **(checked)**.

## Field rules

- **name**: the official or best-known name, written in English.
- **slug**: kebab-case, unique, and the same as the file name **(checked)**.
- **country, region, city**: city means the nearest town or city.
- **lat, lng**: the coordinates of the site itself, not the city centre. Use at most 4 decimal places and stay within range **(checked)**. Take them from Wikipedia/Wikidata or the official site, and say which in your notes.
- **status**: always `"draft"` when the agent creates a file. Only a human publishes, in Decap.
- **legend**: 60 to 100 words **(checked)**. See *Voice* below.
- **images**: exactly 4 **(checked)**. The first one is the cover. Each needs:
  - `src`: a local file that must exist **(checked)**.
  - `alt`: what is actually in the frame.
  - `credit`: the author's name.
  - `licence`: one of CC0, Public domain, CC BY, CC BY-SA **(checked)**. NC and ND licences, "fair use" and unknown licences are not allowed.
  - `sourceUrl`: the file page.
- **chips**: 1 to 3, from this list only **(checked)**:
  - Curse: the place or its land is said to be doomed.
  - Apparition: ghosts or figures seen.
  - Possession: stories of people taken over.
  - Ritual: rites, offerings or practices tied to the legend.
  - Black Magic: witchcraft, sorcery, spells.
  - Unknown Entity: something that isn't a ghost and has no name.
  - Vanishing: people or things said to disappear.
  - Abandoned: left empty, such as ruins, ghost villages or closed asylums.
  - Religion: tied to a temple, church, shrine or belief, described respectfully.
  - On Screen: featured in films, TV, games or books.
- **type**: exactly one of the following **(checked)**:
  - castle, fort, palace, manor, house, hotel
  - inn or pub, theatre, hospital or asylum, prison, temple or church
  - cemetery, ship or lighthouse, bridge or road, forest or lake
  - cave, village, school, tunnel or mine, other
- **era**: a short phrase, e.g. "17th century" or "1890s".
- **phenomena**: 1 or more from the following list **(checked)**:
  - apparition, footsteps, voices, screams, cold spots, objects moving
  - lights, music, smells, touch, shadow figures, animals
- **openToVisitors**: one of `yes`, `limited`, `exterior-only` or `no` **(checked)**.
- **visiting**: one line of 25 words or fewer **(checked)**. Give facts only (season, tours, closures) and no prices, because prices go stale.
- **sources**: at least 2, from at least 2 different websites **(checked)**. At least one must be reputable: an official site, a heritage body, Wikipedia or a news outlet. Blogs and ghost-tour sellers can only be the second source, never the only support for a claim.

## Voice

The tone is a quiet archivist's, like the entries on Saya in Underworld: plain, factual, slightly cold.

- Frame every supernatural claim as reported: "is said to", "visitors report", "locals say". Never state a haunting as fact.
- Use short sentences. Do not use exclamation marks, "spooky", "chilling", "terrifying" or "you won't believe". Do not address the reader.
- Write it in your own words. Never copy or lightly reword a sentence from a source.
- Use one concrete detail (a date, a name, an object) rather than three adjectives.
- Describe religious sites and beliefs respectfully.

## What not to add

The validator hard-blocks the following:

- any place in `content/_guard/blocklist.json`, by name, alias or distance
- banned wording about suicide, genocide, massacres or atrocities, anywhere in the file
- a legend that ties a death to a year from 1970 onward, unless a human approves it in `content/_guard/approved.json`

If an entry is blocked, it is excluded. Do not rephrase it to get past the check. Beyond those hard blocks, the rules are:

- Real suicide sites, and places known mainly for a recent death.
- Sites of genocide, massacres, war atrocities, or other places of mass real-world suffering, unless the entry is about an older folklore legend there and the user has approved it.
- Private homes, and any place where the entry would point people at someone's residence.
- Places with no folklore or legend beyond "it's creepy".
