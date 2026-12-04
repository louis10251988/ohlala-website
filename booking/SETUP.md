# Suite Book setup

Suite Book pages are off on production (`main`, `ohlalasalonstudio.com`, and the production `*.pages.dev` hosts). Preview branch deployments leave them on, so a branch URL such as `https://<branch>.ohlalasalonstudio.pages.dev/book/cultural-hair-care` still opens. Set `SUITE_BOOK_ENABLED` to `on` or `off` on the Pages project to override that. Tenant “Book” buttons use the phone number already on the page while this is off. Flip `SUITE_BOOK_PUBLIC_LINKS` in `tenant-sites/template/render.mjs` and rebuild the tenant pages when those buttons should open `/book/<slug>` again.


The preview runs without any of these. Visits stay in the browser, and email, text, cards, and calendars stay in stub mode. Add the bindings below on the Cloudflare Pages project when you want shared storage and live test-mode delivery. Do not paste secret values into the repo.

Production deploys are not part of this change. Add the same bindings to the preview environment first.

## D1 (preferred)

1. Create a D1 database named `ohlala-booking`.
2. Pages → the site project → Settings → Bindings → D1 database.
3. Variable name: `BOOKING_DB`
4. Run `booking/schema.sql` in the D1 console.
5. The first request for `demo-stylist` seeds that stylist.

If `BOOKING_DB` is missing, the API uses demo mode and does not store visits on the server.

## KV (only if you skip D1)

Pages → Settings → Bindings → KV namespace.

Variable name: `BOOKING_KV`

D1 wins when both are bound. The value layout is the same JSON document per stylist (`tenant:<slug>`).

## Plain environment variables

Pages → Settings → Environment variables. Use encrypted variables for every secret. Set them on Preview before Production.

| Name | Purpose |
| --- | --- |
| `BOOKING_SECRET` | Signs webhook bodies when a hook has no secret of its own. |
| `JOB_SECRET` | Required once D1 or KV is bound. Send it as `x-job-secret` to `POST /api/booking/jobs/reminders`. |
| `STRIPE_SECRET_KEY` | Test secret only. A live secret is refused. |
| `EMAIL_PROVIDER` | `resend` or `postmark`. |
| `EMAIL_API_KEY` | Provider API key. |
| `EMAIL_FROM` | From address those providers will send. |
| `SMS_API_KEY` | Vonage API key. US and Canada numbers only. |
| `SMS_API_SECRET` | Vonage API secret. |
| `SMS_FROM` | Vonage sender id or number. |
| `GOOGLE_CLIENT_ID` | Google OAuth client for Calendar. |
| `GOOGLE_CLIENT_SECRET` | Google OAuth secret. |
| `GOOGLE_CALENDAR_ID` | Optional. Defaults to `primary`. |
| `GOOGLE_CALENDAR_ACCESS_TOKEN` | Optional short-lived token if you are not using the connect link. |
| `MICROSOFT_CLIENT_ID` | Microsoft app for Outlook calendar. |
| `MICROSOFT_CLIENT_SECRET` | Microsoft app secret. |
| `MICROSOFT_GRAPH_TOKEN` | Optional short-lived Graph token. |

Stripe publishable keys are not read. Test charges, when a test secret is present, are confirmed on the server with Stripe’s test card method. With no secret, the visit is marked paid in stub mode and no card is contacted.

## OAuth redirect URLs

Google and Microsoft need these callback URLs on the app:

- `https://<your-host>/api/booking/oauth/google/callback`
- `https://<your-host>/api/booking/oauth/outlook/callback`

The studio desk links are `/api/booking/oauth/google/start?slug=<slug>` and the Outlook twin. Until the client id is set, those links return to the desk with `calendar=missing`.

When D1 or KV is bound, the refresh token is stored on the stylist record. In demo mode the token is handed back to that browser only.

## Reminders

Pages does not run a timer by itself. Call this every few minutes from a Cloudflare Cron Trigger or any scheduler:

`POST /api/booking/jobs/reminders`

Header: `x-job-secret: <JOB_SECRET>`

Body: `{ "slug": "demo-stylist" }`

Without `JOB_SECRET`, the route stays open only while storage is unbound, so the desk button can run a check on the preview.

## What the public page shows

Price text is off unless the stylist turns on “Show prices” in the desk. That default is stored as `showPrices: false`. Amounts inside the desk are for the stylist. The test payment step does not print an amount while the public setting is off.
