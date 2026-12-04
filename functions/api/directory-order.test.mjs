import assert from "node:assert/strict";
import test from "node:test";
import { bookAction, sortDirectory } from "./directory-order.mjs";

const FER = "42ad8d61-6c23-8139-870a-e1f2c817ab34";

function pageId(pro) {
  const photo = String(pro.photo || "");
  const match = photo.match(/\/headshots\/([0-9a-f-]{32,36})\./i);
  return match ? match[1].toLowerCase() : "";
}

test("pinned pros lead, and Book Now follows the website then the booking link", async () => {
  const res = await fetch("https://ohlalasalonstudio.com/api/directory?location=summerville");
  assert.equal(res.status, 200);
  const live = await res.json();
  assert.equal(live.length, 4);

  const ordered = sortDirectory(live);
  assert.equal(pageId(ordered[0]), FER);
  const unpinned = live.filter((pro) => pageId(pro) !== FER).map((pro) => pro.name);
  assert.deepEqual(ordered.slice(1).map((pro) => pro.name), unpinned);

  const actions = ordered.map((pro) => ({ name: pro.name, id: pageId(pro), action: bookAction(pro) }));
  for (const row of actions) {
    if (!row.action) continue;
    const path = new URL(row.action.href, "https://ohlalasalonstudio.com").pathname;
    assert.equal(/^\/book(?:\/|$)/i.test(path), false, row.name);
    assert.equal(/^\/booking(?:\/|$)/i.test(path), false, row.name);
    assert.equal(row.action.label, "Book Now");
  }

  const byId = Object.fromEntries(actions.map((row) => [row.id, row.action]));
  assert.equal(byId[FER].href, "/tenant-preview/cultural-hair-care/");
  assert.equal(byId[FER].newTab, false);
  const site = await fetch("https://ohlalasalonstudio.com" + byId[FER].href);
  assert.equal(site.status, 200);

  for (const pro of ordered) {
    const action = bookAction(pro);
    if (pageId(pro) === FER) continue;
    if (pro.website) {
      assert.equal(action && action.href, pro.website);
      assert.equal(action.newTab, true);
    } else if (!pro.bookingUrl && !pro.vagaroUrl) {
      assert.equal(action, null);
    }
  }

  const hidden = ordered.filter((pro) => !bookAction(pro)).map((pro) => pro.name);
  assert.ok(hidden.length >= 1);
});

test("Notion website and pin win, and suite booking links are skipped", () => {
  const blockedSite = {
    name: "Example",
    notionPageId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
    website: "https://example.com/book/now",
    bookingUrl: "https://example.com/real",
  };
  assert.deepEqual(bookAction(blockedSite), {
    label: "Book Now",
    href: "https://example.com/real",
    newTab: true,
  });

  const showcase = {
    name: "Showcase",
    photo: "https://ohlalasalonstudio.com/headshots/" + FER + ".png",
  };
  const second = { name: "Second", featuredOrder: 2, notionPageId: "cccccccc-cccc-cccc-cccc-cccccccccccc" };
  assert.deepEqual(sortDirectory([second, showcase]).map((pro) => pro.name), ["Showcase", "Second"]);
  const moved = { ...showcase, featuredOrder: 4 };
  assert.equal(sortDirectory([moved, second])[0].name, "Second");

  const bookingOnly = {
    name: "Booked",
    bookingUrl: "https://ohlalasalonstudio.com/booking/secret",
    vagaroUrl: "https://www.vagaro.com/example",
  };
  assert.deepEqual(bookAction(bookingOnly), {
    label: "Book Now",
    href: "https://www.vagaro.com/example",
    newTab: true,
  });

  const none = { name: "None", bookingUrl: "/book/demo-stylist", website: "" };
  assert.equal(bookAction(none), null);
});
