// Serves the booking page at /book/<tenant> without a rewrite to a .html file.
// Pages pretty-URL redirects would otherwise send /book/<tenant> to /booking/book
// and drop the stylist from the address.

import { notFoundPage, suiteBookEnabled } from "../suite-book-gate.js";

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Book a visit</title>
  <meta name="description" content="Book a visit with a stylist at Oh La La Salon and Studios in Summerville, SC.">
  <link rel="stylesheet" href="/booking/app.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700&family=Playfair+Display:wght@600&display=swap">
</head>
<body>
  <a class="skip" href="#app">Skip to booking</a>
  <div id="app"></div>
  <noscript><p>Turn on JavaScript to choose a time and book.</p></noscript>
  <script type="module" src="/booking/app.js"></script>
</body>
</html>
`;

export async function onRequest(context) {
  if (!suiteBookEnabled(context.env, context.request)) return notFoundPage(context);
  return new Response(PAGE, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
