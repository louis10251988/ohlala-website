import { approvedProfiles } from "./api/public-index.js";
import { stripMoney } from "./api/pros-data.js";

function lineFor(pro) {
  const services = (pro.services || []).map((item) => stripMoney(item.name)).filter(Boolean).slice(0, 8);
  const where = [pro.businessName, pro.suite, "Summerville, SC"].filter(Boolean).join(", ");
  const langs = (pro.languages || []).filter(Boolean);
  const bits = [
    where,
    services.length ? "Services: " + services.join(", ") : "",
    langs.length ? "Languages: " + langs.join(", ") : "",
  ].filter(Boolean);
  return `- [${pro.name}](https://ohlalasalonstudio.com${pro.profilePath}): ${bits.join(". ")}.`;
}

export function llmsText(profiles) {
  const people = (profiles || []).filter((pro) => pro && pro.profilePath && pro.name);
  const lines = [
    "# Oh La La Salon & Studios",
    "",
    "> Private salon suites at 4498 Ladson Rd, Summerville, SC 29485. Independent beauty and wellness professionals lease suites and see clients one-on-one. The leasing phone is (843) 420-9965. Appointments are booked with each professional, not with Oh La La. Service prices are not listed on the website.",
    "",
    "## Location",
    "",
    "- [Summerville studio](https://ohlalasalonstudio.com/locations/summerville): 4498 Ladson Rd, Summerville, SC 29485. Suite access is open 24 hours, 7 days a week. Each professional sets their own appointment hours.",
    "",
    "## Professionals",
    "",
  ];
  if (!people.length) {
    lines.push("Approved professionals are listed here after a directory manager sets Status to Approved. The list refreshes about every 5 minutes. Pending and Hidden profiles stay off the site.");
  } else {
    lines.push(...people.map(lineFor));
  }
  lines.push(
    "",
    "## Site",
    "",
    "- [Home](https://ohlalasalonstudio.com/): private salon suite leasing in Summerville, South Carolina.",
    "- [Suites](https://ohlalasalonstudio.com/suites): what a leased suite includes.",
    "- [FAQ](https://ohlalasalonstudio.com/faq): leasing questions. This is not the booking page for a professional.",
    "- [Join the directory](https://ohlalasalonstudio.com/pros/join): tenants submit a profile. It stays pending until it is approved.",
    "",
  );
  return lines.join("\n");
}

export async function onRequest(context) {
  const profiles = await approvedProfiles(context.env);
  return new Response(llmsText(profiles), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
