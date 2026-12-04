# New tenant site checklist

Use this for every new suite pro. The roles are Owner, Manager & Coach, and Daily Operations. Do not skip a step.

The site stays a preview until the Owner says go-live.

## 1. Intake — Daily Operations

1. Copy `tenant-sites/tenants/_template.yaml` to `tenant-sites/tenants/<slug>.yaml`.
2. Fill in only what the tenant sent: business name, stylist name, specialty, logo, colors, services, hours, suite, socials, booking link, languages spoken, photos, and location id.
3. Leave prices out. `showPrices` stays false.
4. Leave reviews out. Do not add stars, quotes, or testimonials unless each one has a real source the tenant can point to.
5. Mark every photo that is not the tenant's own work with `isExample: true`.
6. Run:

```bash
npm run new-tenant -- tenant-sites/tenants/<slug>.yaml
npm run check-tenants
```

7. If the command prints an error, fix the named field and run it again. Do not edit the page code.

## 2. Preview — Manager & Coach

1. Open the preview link for this tenant.
2. Read every line with the tenant. The tenant must say the text is right.
3. Look at every photo with the tenant. The tenant must say the photo is theirs, or it must still show the Example label.
4. Confirm there is no price and no review on the page.
5. Confirm the address, suite, hours, and phone match the location file and the tenant's own facts.

## 3. Go-live — Owner

1. The Owner buys the domain and pays for it.
2. The Owner says go-live. That word is the only approval to leave preview.
3. Only after that word: connect the domain and deploy the production site.
4. Daily Operations does not buy the domain, does not change DNS, and does not deploy production.
5. Manager & Coach does not deploy production and does not change DNS.

Until the Owner says go-live, the site stays `noindex` on the preview host.
