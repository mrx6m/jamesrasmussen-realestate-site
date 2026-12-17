# James Rasmussen realtor site

Static site, no dependencies. `node build.mjs` writes `dist/`.

- Settings and compliance details (DRE number, site URL): `config.json`
- Niche pages: `pages/*.md`
- Blog posts: `posts/YYYY-MM-DD-slug.md` with front matter `title`, `description`, `date`, `slug`, `tags`. Add `draft: true` to hold one back.
- 3D scene: `assets/scene.js` (three.js from jsDelivr). Styles: `assets/style.css`.

Hosting: Netlify Free, built from the GitHub repo mrx6m/jamesrasmussen-realestate-site (see Current state). Build command `node build.mjs`, output `dist`, set in `netlify.toml`.
Publishing a post: add the Markdown file here, then redeploy. Posts go public only after James says yes.

## Current state (Dec 17, 2026)
- Google Ads tag (Dec 17, James approved): `adsTag()` in build.mjs plus `googleAdsTag` and `googleAdsContactLabel` in config.json count phone and email taps from ad visitors; the privacy page explains it. Keep these in every polish; removing them stops lead counting for his ads.
- James chose the 3D home page in `assets/scene.js` ("Yes, let's keep this one, it looks great"). Keep polishing it; don't replace it with another style. Earlier tries he rejected: the first plain 3D looked "fake and video game ... cheap and old"; an editorial photo-led version was dropped because "the first site was better". Old files are in `archive/`.
- Look: golden hour into night over the bay, physical sky, reflective water, bloom, film grade (vignette, grain). Luxury dark UI: Cormorant Garamond + Manrope, champagne accent, glass panels, rectangular buttons.
- Readability fix done: dark radial scrim behind the hero text, stronger glass (.62 plus a darkening backdrop) on panels, sun moved off the headline (azimuth 162). Keep text readable over bright sky in any polish.
- James's style rules: single hyphens only, never long dashes or double dashes, in any text on the site.
- DRE #02433749 is in config.json and shows in the hero, footer, legal line, about page, schema and llms.txt.
- Google 3D Tiles version (`assets/scene-google.js`) is built but off. James chose not to use it; don't turn it on unless he asks.
- Private preview (Claude page, owner only): https://claude.ai/artifact/RYt69wwKz8yn7cxi9SyMcN, slug c6cede8d-39d7-4dae-a90e-4ae0b17e1fe3. Rebuild with `PREVIEW=1 node build.mjs`, then republish the 12 files (index, 404, assets/scene.js, assets/style.css, blog index, 2 posts, 4 topic pages incl. about, privacy) with mode replace. Its security policy blocks remote images and fetches to other hosts.
- No browser here to view renders. Check changes with `node --check assets/scene.js` and a stubbed run of the scene in node before republishing.
- LIVE since Dec 17, 2026: https://jamesrasmussen-realestate.netlify.app (Netlify project jamesrasmussen-realestate, free plan, site id 312a76df-fe3e-4fa9-bde9-e7be6d3ae013). James chose to go live with both articles before Compass's written approval. Production build: `SITE_URL=https://jamesrasmussen-realestate.netlify.app node build.mjs` (no PREVIEW). Deploys are automatic: Netlify is linked to the GitHub repo (James linked it Dec 17 and checked the live site), so every push to main goes live. Any change that goes public (new post, design change) still needs James's yes.
- GitHub (Dec 17): source is in the private repo mrx6m/jamesrasmussen-realestate-site, branch main (dist/ and live-upload/ are ignored). `netlify.toml` sets the build (`node build.mjs`, publish `dist`, SITE_URL). Netlify is linked to it (Dec 17), so every push to main deploys live within a minute or two. Daily polish: edit here in /mnt/project-files/realtor-site, test the build, then copy the changed files into a fresh clone of the repo (add_repo with push access, then `git clone --depth 1`), commit and `git push origin main`. Only push changes James has said yes to, because a push goes public.
- Positioning (James, Dec 17): lead with water-view and bay-view homes around San Francisco, since very few SF homes are truly on the water. Mention true waterfront only where it exists, like Tiburon and Belvedere (smaller pockets such as Sausalito, Alameda and the San Rafael Canal). San Rafael is a served area (James, Dec 17): on the view page, in config areasServed and the areas FAQ; keep it. Page is `pages/water-view-homes.md` (/water-view-homes/, nav label "Bay Views"); article is `posts/2026-12-16-buying-a-water-view-home-bay-area.md`. Old /waterfront-homes/ and the old article address 301-redirect in `netlify.toml`. Don't bring back "waterfront" as the main pitch in copy, titles or meta.
- Minchen Team sales page (James, Dec 17): /minchen-team-sales/, built in build.mjs from `data/minchen-team-sales.tsv` (price TAB address; 202 sales after removing duplicates, from the past-sales lists on Steven's and Kelly's Compass profiles). Linked in the nav ("Team Sales") and footer. James has written approval from Steven, Kelly and Compass. Rules: always credit them as Minchen Team sales (Steven Minchen DRE #01367542, Kelly Minchen DRE #01811086, James is a member), never as James's own; don't say which side the team represented; keep the note that some closed at earlier brokerages. Photos (James, Dec 17): use the Compass listing photo for every sale listed by Compass, Coldwell Banker or Sotheby's International Realty (he says Compass owns them and he has express permission); sales listed by other brokerages, like Keller Williams, stay text only. Thumbnails live in `assets/sales/thumbs/<slug>.jpg` at 480x320 (slug = street lowercased, non-letters/digits as hyphens) and show up on the page automatically; the featured photo is in `assets/sales/` at 900x412. Always host here, never hotlink. Keep this page in every polish.
- Commits: don't author commits as James or anyone else to get past Netlify's contributor limit. Commit under your own identity.
- Still open: confirm office address (891 Beach St) and Compass Marketing written approval. James OK'd both articles by choosing to go live with them. Never invent sales, reviews, testimonials or stats. LinkedIn stays off the site. No Compass office phone line on the site (James, Dec 17); his own phone and email are the contacts.

## Google Photorealistic 3D Tiles (optional home-page scene)
- `assets/scene-google.js` flies over Google's real 3D San Francisco (Aquatic Park, Marina, downtown, Golden Gate, Sausalito, Bay Bridge) by scroll, golden hour into blue hour.
- It turns on only when a key is present: set `GOOGLE_MAPS_KEY` in the host's environment settings (preferred, James adds it himself) or `googleMapsKey` in config.json. Never paste the key in chat.
- Key setup (James's steps): Google Cloud account with billing, enable Map Tiles API, create an API key restricted to Map Tiles API and the site's address, set a budget alert.
- Cost (Google pricing page, Dec 17 2026): 1,000 free root-tileset requests a month (about one per visit; a session lasts up to 3 hours), then $6 per 1,000. Daily cap 10,000 root requests.
- Rules: show "Google Maps" or the logo plus the data credits (the #map-credit line does this), no caching of tiles.
- Cannot run in the Claude preview page: its security policy blocks Google's tile servers. Needs a real host.
- `?classic` on the URL forces the hand-built scene. If tiles fail to load, the built scene takes over automatically.
- Untested against live Google tiles (no key yet): camera heights and the night tint may need tuning on first run.
