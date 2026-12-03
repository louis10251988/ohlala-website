# Launch a tenant site

Each pro gets a separate site on a domain they use with clients. The site is not a page on ohlalasalonstudio.com. Suite Book stays on the Oh La La site at `/book/<slug>`.

Do this later, when a pro is ready. This file does not buy a domain, connect DNS, or deploy.

## New tenant site in minutes

Copy `tenant-sites/tenants/_template.yaml`, fill it in, and run:

```bash
npm run new-tenant -- tenant-sites/tenants/studio-name.yaml
npm run check-tenants
```

The steps and the go-live rule are in `docs/new-tenant-launch-checklist.md`.

`check-tenants` is the CI check. It blocks a missing name, specialty, phone, booking link, or suite (use `suite: none` when the location has no suite), a color it cannot read, hours that are mistyped, backwards, or overlapping, any price while `showPrices` is false, any rent price, a review without a source, and an example photo with no Example label. A new Oh La La address is one file in `tenant-sites/locations/`. Point the tenant `locationId` at it. The page reads the salon name, street, and map link from that file.

Colors that fail contrast are replaced at build with a readable fallback. Fix them in the tenant file so CI stays green.

`spokenLanguages` is a fact about the stylist, such as English and Spanish. The site itself stays English.

Book, Call, Directions, and Instagram taps dispatch `tenant-event` on `window` with `{ type, path }`. No cookies and no personal data. To connect Cloudflare Web Analytics later, listen for that event. This repo does not load the analytics script.

Share images are `assets/og.png`, 1200×630, made from the hero photo and the business name.

## 1. Add the pro

Copy `tenant-sites/tenants/cultural-hair-care.json` to `tenant-sites/tenants/<slug>.json`. Fill in only facts the pro gave you. Leave `showPrices` false until they ask to print prices. Leave a price null when they did not give one.

Add the same slug, services, and hours in `booking/lib/tenant-seeds.js` so `/book/<slug>` opens. Keep `showPrices: false` there too.

`instagramPosts` can list image URLs (`src`, `href`, `alt`). If `INSTAGRAM_TOKEN` and `INSTAGRAM_USER_ID` are set in the environment when you run the build, the script reads recent image posts from the Instagram graph and uses those instead. Do not commit the token. With neither a token nor URLs, the page keeps the Instagram link and does not show an empty photo grid.

`goals` are the one-tap choices at the top of the service list. `firstVisit` is the new-client note. Leave `firstVisitConfirmed` false until the pro writes it. `depositCents` and `smsReminders` stay off until the pro asks. Deposits use Stripe test mode only. Text reminders stay a stub until texting keys exist. `rebookWeeks` on a service queues a test email that links back to that service. None of these print a price on the public page while `showPrices` is false.

Build:

```bash
node tenant-sites/template/build.mjs
```

`tenant-preview/<slug>/` is the copy this repo can serve before a domain exists. `dist-tenants/<slug>/` is the folder a later Pages project publishes. `dist-tenants/` is gitignored.

## 2. Domain

In the Oh La La Cloudflare account, the owner buys the pro's domain and clicks pay. Use a domain the pro asked for. The sample canonical hosts (`culturalhaircare-example.com`, `petalnails-example.com`) are examples only.

## 3. Pages project

Create a new Cloudflare Pages project for that pro. Point it at this repo.

- Build command: `node tenant-sites/template/build.mjs --slug <slug> --mode standalone`
- Output directory: `dist-tenants/<slug>`

Leave the existing Oh La La site project alone. Its build command stays empty and its output stays the repo root.

## 4. Custom domain and SSL

In that new Pages project, add the custom domain. Wait until the certificate says it is active before sending the link to clients.

## 5. Google Search Console

Add the pro's domain. Submit `https://<their-domain>/sitemap.xml`.

## 6. Google Business Profile

Create or claim the pro's profile at their suite. Use the salon name and street from `tenant-sites/locations/<id>.yaml`, plus the suite in the tenant file. Use the pro's phone, not the leasing phone in that location file. Link the new domain.

## 7. Oh La La /pros page

When the pro's site is live, point that pro's Book now link on the Oh La La `/pros` page to the tenant site. The tenant site's own Book now button keeps sending clients to Suite Book at `/book/<slug>`.
