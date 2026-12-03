# Launch a tenant website later

This is the template only. No domain is being bought now. Each sample uses a made-up `.example` domain, which cannot be registered. The preview lives on the Oh La La site until a real domain exists.

Oh La La buys the domain in its own Cloudflare account. The owner pays. An agent never purchases a domain.

## When a tenant is ready

1. Pick a name with the tenant. In the Cloudflare dashboard, open **Domain Registration** and search it. Confirm it is available and that the price is the one the owner expects. Do not check out.
2. The owner signs in to Cloudflare Registrar and pays himself. The domain is registered to Oh La La, and DNS stays in this same account.
3. In `tenant-sites/tenants/<id>.json`, set `domain` to the real hostname and set `indexable` to `true`. Put the scheduler URL in `bookingUrl`. Leave `showPhone` false unless that tenant wants a phone link.
4. Run `node tenant-sites/build.mjs <id>`.
5. Create one Cloudflare Pages project for that tenant. Point it at this repo, set the root directory to `tenant-sites/<id>`, and leave the build command empty. Attach the new domain as a custom domain. Because the domain is already in this Cloudflare account, Pages can add the DNS records itself.
6. On the Oh La La pro list, put that same URL in **Website**. Book now on `/pros/<name>` then opens the tenant’s site.

## If a tenant leaves

1. Remove the custom domain from that Pages project so the site stops answering on it.
2. The owner chooses: let the registration expire, keep it, or hand it to the tenant. To hand it over, unlock the domain in Cloudflare Registrar and give the tenant the auth code. The tenant starts the transfer at their own registrar and pays any transfer fee. Oh La La stays the registrant until that transfer finishes.
3. Clear the **Website** field on the pro list if the profile should no longer link there.
