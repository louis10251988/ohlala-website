# Suite Book feature checklist

Statuses: **Done** (works in the preview), **Partial** (real behavior, thinner than the full reference), **Missing** (not built).

Salon priority is first. The preview tenant is Demo Stylist at `/book/demo-stylist`. The desk is `/booking/dashboard.html` with access code `studio-demo`. Prices are hidden on public pages unless the stylist turns them on.

## Salon priority

| Feature | Status | Notes |
| --- | --- | --- |
| Service menu as separate booking types | Done | Duration, questions, hours, buffers, and link per service. Clone, disable, reorder fields, unlisted links. |
| Pay in full at booking | Partial | Stripe test secret confirms a test PaymentIntent. No secret: stub confirmation, no card call. Live secrets are refused. Wallets are whatever the Stripe test account enables; this UI does not mount a card element. |
| Buffers before and after, across services | Done | A buffer on any visit pads that visit. The next service cannot start inside the gap. Same-start group seats do not pad each other. |
| Minimum notice and how far ahead | Done | Per service. |
| Email and SMS reminders | Partial | Two email reminders plus an SMS slot are stored and a reminder job sends them. Without provider keys the job records a stub. SMS is limited to US and Canada numbers. |
| Cancel and no-show policy with a cutoff | Done | Clients lose self-serve cancel and reschedule inside the cutoff (default 24 hours, longer on color and bridal). Hosts can always cancel. Optional flat test fee. Deposit field can charge a portion in test mode and leave the rest for the chair. |
| Intake questions, including a photo | Done | Short, long, single, multi, dropdown, date, phone, and a photo upload (size limited). Photo upload is the extra the reference product does not offer. |
| Calendar conflict checking | Partial | Personal holds and other visits block time. Google free/busy and Outlook calendar view run when tokens exist. ICS text can be parsed. Apple CalDAV is not connected. |
| Reschedule, cancel, and add-to-calendar | Done | Confirmation page, manage link, Google, Outlook, Yahoo, and an `.ics` file. Times follow the booker’s timezone; hours are the studio timezone. |
| Book now link, inline embed, popup | Done | `/book/<slug>`, inline iframe, and a popup button. Snippets are on `/booking/` and in the desk. |

## Booking types

| Feature | Status | Notes |
| --- | --- | --- |
| One to one | Done | Default. |
| Group / class seats | Done | Saturday brow studio holds 6 seats. |
| Extra guests on a visit | Done | Emails on the confirmation. |
| Round robin | Partial | Engine assigns the higher-priority free host. Desk can set the mode. Demo page is one stylist. |
| Collective (every host free) | Partial | Engine only. No multi-stylist demo page. |
| Team template copied to members | Missing | |
| Free, paid, pack, subscription | Partial | Free and test-paid visits work. Visit packs can be bought in test mode and spent later. Renewing subscriptions are not billed. |
| One duration per service | Done | Custom minutes. No multi-duration picker on one service. |
| Repeating series | Partial | Booker can ask for the same time on following weeks. Open weeks are kept; conflicts are skipped. |
| Visit packs | Partial | Pay once in test mode, then book with the code before expiry. No expiry warning email. |
| Subscriptions | Missing | |
| Unlisted services | Done | Color consult is off the menu and still has a direct link. |
| One-time links | Done | Desk creates a link that works once. |
| Date polls | Partial | Vote on the demo poll. Host confirm-and-book is an API action, not a full poll editor. |
| Enable / disable | Done | |
| Public directory of every pro | Partial | `/booking/` points at the demo stylist only. |

## Availability

| Feature | Status | Notes |
| --- | --- | --- |
| Reusable schedules | Partial | Studio schedule plus an optional schedule on one service. No library of named schedules. |
| Multiple windows in a day | Done | Demo days split around a break. |
| Specific dates only | Done | Engine supports `mode: "dates"`. The desk editor edits the repeating week. |
| Time off and extra hours | Done | Time off wins. Desk can add both. |
| Named holiday calendar | Missing | Block the date as time off. |
| Slot start interval | Done | Shortest step is 15 minutes. |
| Daily, week, month, and total caps | Done | Cancelled visits do not count. Full color is capped at two a day. |
| One booking per email | Done | Optional per service. |
| Ignore external conflicts | Done | Field on the service. Off in the demo. |
| Look busy | Done | Stable hide of about 1 in N. At least one time stays on a day that has time. |
| Why a day is closed | Done | Desk check, and the public page explains an empty window by offering the waitlist. |
| Host calendar of open hours and busy time | Partial | Visit table plus personal holds. Not a combined drag calendar. |

## Calendars, location, messages

| Feature | Status | Notes |
| --- | --- | --- |
| Google and Outlook connect | Partial | OAuth start and callback store a refresh token when app keys exist, then read busy time and write events. Without keys the connect link explains that it is not configured. |
| Apple / CalDAV | Missing | |
| Read-only ICS feed URL | Partial | Parser is done. The desk does not yet poll a remote feed on a timer. |
| Add to calendar for the client | Done | |
| Custom invitation text | Partial | Confirmation subject and body templates are stored per service when set. |
| In-person address | Done | 4498 Ladson Rd, Summerville. |
| Video or phone location | Partial | A video URL on the service is shown after booking. No auto-created Meet, Teams, or Zoom link. |
| Several locations to choose from | Missing | |
| Confirmation email to client and host | Partial | Sent through Resend or Postmark when configured, otherwise queued in the response. |
| Reminder timing | Done | Stored on the visit and moved when the visit moves. |
| Follow-up after the visit | Partial | Review note and rebook email are queued by the reminder job. Rebook is skipped if they already booked again. |
| SMS | Partial | Stub or Vonage. Non-US numbers are skipped. |
| In-app notification list | Partial | Desk keeps a short note log. |

## Payments

| Feature | Status | Notes |
| --- | --- | --- |
| Stripe test mode | Done | Stub without a key. Test PaymentIntent when the secret starts with the test prefix. Live prefix is refused. |
| PayPal / Venmo | Missing | |
| Platform fee | Missing | This product does not add one. |
| Currency on the service | Partial | Stored. The preview formats USD. |
| Extra Stripe methods (wallets, ACH) | Partial | Server confirm uses the test card method. Wallets need a card element later. |
| Deposits | Partial | Optional deposit in cents. Public copy does not show the figure while prices are hidden. |
| Sales tax | Partial | Basis points on the studio record, added into the test amount, not printed on the public page, and not filed. |
| Coupons and gift balance | Done | `HELLO` covers the visit. `GIFTDEMO` is a balance code. |
| Refunds | Missing | Cancel does not refund. Mark that in the desk and refund in Stripe when a real test payment exists. |
| Cancellation and no-show fees | Partial | Flat test charge when the client cancels inside an allowed window or the host marks a no-show. Failed fee does not block the cancel. |
| Add-ons | Partial | Optional add-on on the cut. Not a separate store. |
| Digital products | Missing | |

## After the booking

| Feature | Status | Notes |
| --- | --- | --- |
| Reschedule and cancel links | Done | Cutoff included. Series cancel is an API flag. |
| Host reschedule and cancel | Done | Desk, including inside the cutoff. |
| Mark no-show | Done | |
| Manual approval | Done | Bridal trial waits until the desk confirms it. |
| Host books for a client | Done | Desk form. Skips the public notice window and still refuses a double book. |
| Block an email | Done | |
| Redirect after booking | Done | Honored when the service has a URL and the page is not embedded. |
| Waitlist | Done | Shown only when the whole window is empty. No automatic offer when a chair opens. |
| Reviews | Done | One note after the visit. Shown on the public page. Hosts can delete. |
| Contacts and CSV | Done | Desk download. API export with the demo token. |
| Webhooks | Partial | Up to 10. Signed POST when a URL is saved. No delivery log UI. |
| REST API | Partial | Health, public page, book/change actions, reminder job, visit list, CSV. Not a full admin API. |
| Zapier / Make | Partial | They can subscribe to the webhook URL. No native app. |
| AI assistant connector | Missing | |
| Importer from another scheduler | Missing | |
| Booking stats | Partial | Counts on the desk. No funnel or ad pixels. |
| GA4 / Tag Manager / TikTok | Missing | |
| Language | Partial | English and Spanish booker chrome. The desk stays English. Other language codes fall back to English. |
| Timezones | Done | Studio hours in America/New_York. Booker can switch. |
| Theme colors | Partial | Accent, and the studio palette. No font library or background image. |
| Custom domain | Missing | Use the Pages host. Do not buy a domain from this change. |
| Remove third-party branding | Done | Pages say Suite Book and Oh La La. |
| GDPR erase | Partial | Desk and API erase an email from visits and contacts. No formal DPA. |
| Bot check | Partial | Honeypot and a fast-submit rejection. No reCAPTCHA. |
| Trusted devices / 2FA | Missing | Desk uses an access code. Change it before real clients. The demo code is public on purpose. |
| HIPAA | Missing | Not offered. |
| Native apps | Missing | The pages are mobile web. |
| Gift certificates | Partial | Balance code, not a designed certificate. |
| Square | Missing | |
| Mutual calendar (client connects theirs) | Missing | |
| Email verification step | Missing | |
| Landing-page builder | Missing | The booking page is the page. |
| File upload other than the reference photo | Missing | |

## Preview limits

- Without D1 or KV, a booking lives in that browser. Another phone will not see it. The confirmation still works on the browser that booked.
- The demo access code and API token are public preview values, not production secrets.
- Public pages do not show currency amounts unless Show prices is on.
