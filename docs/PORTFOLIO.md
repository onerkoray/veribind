# Veribind in the Koray Öner portfolio

The dashboard follows the [ChronoRule](https://chronorule.korayoner.dev/) layout. Start with a question, filter the cases, then inspect a release. The three surfaces use the same type, focus states, theme switch, project menu and footer. The theme follows the system until the reader chooses a preference. Press `/` to focus search where available.

| Surface | Start here | What changes |
| --- | --- | --- |
| Dashboard | `dist/home.html` | Source, quarter and search filter the summary. Outcome narrows the case list. The slider changes the selected scenario. |
| [Bulletin review](REVIEW.md) | Dashboard → **Review bulletin** | Check original Markdown lines, follow a claim and save a digest-bound checklist. |
| Studio | **Open in Studio** or `dist/index.html` | Inspect a scenario, load another panel, trace evidence or export a report. |
| Team | [Local desk](http://127.0.0.1:8080/team) | Review shared claims, record decisions and inspect history through the [Team API](TEAM.md). |

**Copy view** stores the example selection, search text, filters, release and threshold in the URL fragment. Review the search text before sharing it. A file URL is local to its path. The CSV contains original benchmark values. Team credentials and private panels stay outside these links.

Use **Guide** for related projects. [ClaimTrace](INTEGRATIONS.md) connects marked Markdown to structured claims. The other project links offer context on historical availability, verification and temporal rules. They require a connection when followed. The embedded dashboard needs no remote data.

## Maintain the shared design

The [site kit](https://github.com/onerkoray/onerkoray/tree/main/site-kit) supplies the shared stylesheet in `web/kit.css` and the generator in `scripts/kit/kit.mjs`. Keep its [MIT notice](../scripts/kit/LICENSE). The grant covers the kit code. Personal text, marks, artwork and fonts have separate terms. Preserve the notices in `web/` and `web/fonts/`.

Edit [the proposed Verification entry](../integrations/oss/veribind.json) and [project metadata](../web/kit.json) together. The local adapter adds the entry in memory. It leaves the [OSS directory](https://oss.korayoner.dev/) untouched. Run `node scripts/catalog.mjs write` after intentional brand or family changes and review the generated logo and footer. The check below detects unexpected changes to the kit stylesheet or generated assets. Shared additions belong in `web/shell.css` and `web/theme.js`.

## Preview the static site

After the [build prerequisites and WASM build](RELEASE.md), run these commands from the repository root.

~~~sh
node scripts/catalog.mjs
python scripts/build_studio.py
python scripts/build_site.py
python scripts/build_public.py
python scripts/dashboard_smoke.py
python scripts/review_smoke.py
python -m http.server 8090 --bind 127.0.0.1 --directory dist/public
~~~

Open [the local preview](http://127.0.0.1:8090/). The release ZIP also includes `dist/Veribind-Web-1.0.0-rc.1.zip`. Its inner directory contains the static root, including the embedded Studio, icons, preview image, robots file and sitemap. Team runs separately.

The canonical address, social metadata and sitemap assume `https://veribind.korayoner.dev/`. Confirm the domain and proposed repository `onerkoray/veribind` before listing the project. The preview omits the source link until a public repository is confirmed. For a different domain, update the catalogue entry and rebuild. These commands do not deploy anything.
