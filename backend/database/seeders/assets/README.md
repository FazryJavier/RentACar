# Demo assets

Photos and 3D models used by `DemoDataSeeder`. Every file here is listed in `manifest.json` with its source, author and licence, and the test suite fails if a file is missing from the manifest or vice versa.

## Licence policy

Only files whose licence allows redistribution are committed:

- `CC0-1.0`
- `CC-BY-2.0`, `CC-BY-3.0`, `CC-BY-4.0`
- `CC-BY-SA-2.0`, `CC-BY-SA-3.0`, `CC-BY-SA-4.0`

Attribution-licensed files are credited on the website's `/kredit` page (`frontend/src/content/credits.ts`). A frontend test checks that list against this manifest.

Current sources:

- **Photos:** Wikimedia Commons. Each entry links to the file page that states its author and licence. Files were resized (and one cropped), as noted in `modified`.
- **3D models:** [Kenney Car Kit](https://kenney.nl/assets/car-kit) (CC0). The colour-map texture was embedded into each GLB so the file has no external references. These are low-poly illustrations, so the seeder marks them as illustrative.

## Manifest format

```json
{
  "assets": [
    {
      "file": "photo-toyota-avanza.jpg",
      "kind": "photo",
      "car": "toyota-avanza",
      "title": "Toyota Avanza",
      "author": "…",
      "source_url": "https://commons.wikimedia.org/wiki/File:…",
      "license": "CC-BY-SA-4.0",
      "modified": "Resized to 1600 px wide"
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `kind` | `photo`, `model`, `poster` or `condition_photo` |
| `car` | Catalogue key from `Demo\DemoCatalog` that the file belongs to |
| `camera` | Models only, optional: `{position: [x, y, z], target: [x, y, z]}` |
| `poster` | Models only, optional: file name of a poster image listed as a `poster` entry |

Size limits (checked by tests): photos ≤ 400 KB, models ≤ 1.5 MB.

## Private assets

Assets that may not be redistributed go in `private/` (git-ignored), with their own `private/manifest.json` in the same format. Private entries are merged over the public ones, so a private model for the same `car` replaces the public one. Without a `private/` folder the seeder still runs.
