# Price It Before You Build It — The Data Product Value Calculator

> Most data products fail before they're built — nobody priced the value.

A free, open-source calculator that estimates the economic value of a proposed data product **before** you fund it, and gives a clear **Build / Pilot first / Don't build** verdict.

Built by Ananth Hegde, Head of Data Products. MIT licensed.

- **No login, no backend, no cookies.** The calculator runs in the browser and your inputs never leave it. Only anonymous visit counts are kept (see [Analytics](#analytics)).
- **Transparent math.** Every formula lives in one commented file, [`src/model.ts`](src/model.ts), covered by unit tests, and is shown live in the app's "How this works" section.
- **Shareable.** Every input is encoded in the URL, so a link reproduces the exact scenario. Copy a LinkedIn/Slack-ready summary or download a CSV.

---

## Run it locally

Requires Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests for the model
npm run build      # production build in dist/
npm run preview    # serve dist/ locally
```

`npm run build:single` produces one self-contained `dist-single/index.html` (all JS and CSS inlined) for offline sharing or previews.

## Deploy it free

The build is a plain static site in `dist/`. It uses a relative base path, so the same build works at a subdomain root **or** under a path.

**Recommended: `roi.hegdeananth.com` on GitHub Pages.** A subdomain keeps the calculator independent of the homepage (own repo, own deploys, nothing to coordinate) and needs one DNS record.

1. Push this repo to GitHub (public, so it's open source).
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**. The included workflow (`.github/workflows/deploy.yml`) runs the tests, builds and publishes on every push to `main`. While the repo is private it only tests and builds, so after this step open **Actions → Deploy to GitHub Pages → Run workflow** once to go live.
3. **Settings → Pages → Custom domain:** `roi.hegdeananth.com`, then tick **Enforce HTTPS** once the certificate is issued (usually minutes).
4. At **Porkbun → Domain Management → hegdeananth.com → DNS**, add:
   `CNAME` · host `roi` · answer `<your-github-username>.github.io` · TTL 600.

**Alternatives (also free):**

- **Vercel:** "Add New Project" → import the repo (it detects Vite). Then **Settings → Domains → add `roi.hegdeananth.com`**, and at Porkbun add `CNAME roi → cname.vercel-dns.com`.
- **Netlify:** "Add new site → Import from Git", build command `npm run build`, publish directory `dist`. Add the domain and at Porkbun add `CNAME roi → <your-site>.netlify.app`.
- **Under a path (`hegdeananth.com/roi/`):** copy the contents of `dist/` into a `roi/` folder of whatever hosts the homepage and redeploy it. No rebuild needed.

**Before you deploy, edit two places if the address changes:**

- `src/site.ts` — `canonicalUrl`, plus your `homepageUrl` (byline name, "About" links), `linkedinUrl` (LinkedIn link) and `repoUrl` (footer "Open source" link). Each link is hidden while empty. There is deliberately no email address anywhere on the site.
- `index.html` — the `canonical`, `og:url`, `og:image` and `twitter:image` URLs (LinkedIn needs absolute URLs for the preview card). `public/og-image.png` is the 1200×630 card image.

After deploying, paste the URL into LinkedIn's [Post Inspector](https://www.linkedin.com/post-inspector/) to refresh the preview card.

---

## The model

Inputs are grouped into four cards: **who uses it**, **value per year**, **trust haircut** and **cost**.

| Step | Formula |
| --- | --- |
| Productivity | users × hours saved per user per month × 12 × loaded hourly cost |
| Revenue | incremental annual revenue × attribution confidence |
| Gross value | productivity + revenue + expected loss avoided + annual cost avoided |
| Trust | average(freshness, quality, lineage, ownership); trust-adjusted value = gross × trust ÷ 100 |
| Monthly cash flow | from month (time to first value + 1): trust-adjusted value × adoption that year ÷ 12 − run cost ÷ 12 |
| NPV | −build + Y1/1.08 + Y2/1.08² + Y3/1.08³ |
| Payback | month the cumulative undiscounted cash line crosses zero (interpolated) |
| ROI multiple | 3-year benefits ÷ (build + 3-year run cost) |
| Break-even adoption | (build + PV run cost) ÷ PV benefits × Year-3 adoption |

**Verdict:** **Build** if NPV > 0 and payback < 18 months · **Pilot first** if NPV > 0 but payback is 18–36 months or trust < 50 · **Don't build** if NPV ≤ 0.

**Scenarios:** Conservative / Base / Optimistic multiply every value stream by ×0.6 / ×1.0 / ×1.4 and shift trust −10 / 0 / +10 (capped 0–100).

**Sensitivity:** NPV with adoption, trust, revenue attribution and build cost each moved ±25%, one at a time, within the selected scenario.

### Judgment calls (where the spec left room)

These are the choices I made and why. Each is easy to change in `model.ts`.

1. **All value streams scale with adoption**, including cost avoided. You can't switch off the old report or vendor until people have moved. Value is entered "as if every user were active".
2. **Run cost starts at go-live**, not at funding. The build cost is assumed to fund the build period; charging both during the build would double count.
3. **Time to first value delays benefits month by month** (fractional months allowed). A value over 12 months pushes into Year 2 as well, which is the honest reading of "delays benefits".
4. **NPV discounts annual cash flows** (end of each year) at 8%, the convention most finance teams expect. Payback and the chart use monthly, undiscounted cash, which is how executives read payback.
5. **"Decisions per user per month" doesn't feed NPV.** Adding a value per decision would double count the value streams. It drives a *value per decision* sanity check instead.
6. **Break-even adoption keeps the ramp's shape.** It's the Year-3 share of users needed for NPV = 0, with Years 1 and 2 scaled proportionally. Above 100% is shown as unreachable. NPV is linear in adoption, so it's solved exactly, not searched.
7. **Trust < 50 forces "Pilot first"** even when payback is fast, per the spec. Trust = 0 forfeits all value.
8. **Payback beyond 36 months** shows ">36 months" when the product is net-positive each month, and "Never" when run cost exceeds value.
9. **Trust uses four sub-sliders**, averaged, because "trust" is easier to argue about when it's broken into parts.
10. **Presets are generic and illustrative**, sized for a mid-to-large enterprise. They are not any real company's numbers.

## Tech choices

**React + Vite + TypeScript + Tailwind CSS**, with **hand-rolled SVG charts** instead of a chart library. React keeps the live-updating UI simple and testable; hand-rolled SVG keeps the bundle small (about 85 KB gzipped JS in total) and gives full control over the look. A single HTML file would have meant fighting the stateful UI without components; the `build:single` script gives you a one-file version anyway when you need it.

- No runtime dependencies beyond React.
- Fonts: system font stack (Inter where installed). No web-font request, so the page loads fast and calls no third party.
- Accessible: every input has a label, sliders have exact-value text boxes, the scenario toggle is a keyboard radio group, charts have text descriptions, and the layout works at 360px.

## Project structure

```
src/
  model.ts          every formula, pure functions, commented
  model.test.ts     unit tests (NPV, payback, break-even, verdicts, edge cases)
  presets.ts        four one-click examples
  url.ts            shareable URL encoding/decoding with clamping
  format.ts         $K/$M formatting and friendly number parsing ("2.5M")
  site.ts           canonical URL, LinkedIn and repo links
  App.tsx           layout, summary, CSV, sharing
  components/       fields, results panel, charts, "How this works"
```

## Analytics

The live site counts visits with [GoatCounter](https://www.goatcounter.com): free, open source, cookieless, and no consent banner needed. It records page views (path only, never the scenario in the URL), the referring site, browser size and country, plus these named click events:

| Event | When |
| --- | --- |
| `homepage-click` | Someone clicks the author's name, "About Ananth" or "About the author" to open hegdeananth.com |
| `linkedin-profile-click` | Someone clicks the LinkedIn link to open the author's LinkedIn profile |
| `github-click` | Someone clicks the "Open source" link |
| `shared-scenario-open` | Someone opens a shared scenario link |
| `copy-summary`, `copy-link`, `download-csv` | Someone uses a sharing button |

It never records inputs, results, cookies, fingerprints or anything that identifies a person. The site code lives in `src/site.ts` (`goatcounterCode`); set it to `""` to turn analytics off. Code in `src/analytics.ts`. Analytics are skipped on localhost and in file previews.

## License

MIT © 2026 Ananth Hegde. Estimates, not promises. The point is to argue about assumptions before you spend, not after.
