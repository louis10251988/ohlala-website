import assert from "node:assert/strict";
import test from "node:test";
import { suiteBookEnabled } from "./suite-book-flag.js";

function request(host) {
  return new Request(`https://${host}/book/cultural-hair-care`);
}

test("production hosts and main stay off", () => {
  assert.equal(suiteBookEnabled({ CF_PAGES_BRANCH: "main" }, request("ohlalasalonstudio.com")), false);
  assert.equal(suiteBookEnabled({}, request("ohlalasalonstudio.com")), false);
  assert.equal(suiteBookEnabled({}, request("www.ohlalasalonstudio.com")), false);
  assert.equal(suiteBookEnabled({}, request("ohlala-website.pages.dev")), false);
  assert.equal(suiteBookEnabled({}, request("ohlalasalonstudio.pages.dev")), false);
});

test("preview branch aliases stay on", () => {
  assert.equal(suiteBookEnabled({ CF_PAGES_BRANCH: "cursor/hide-suite-book-ee94" }, request("ohlalasalonstudio.com")), true);
  assert.equal(suiteBookEnabled({}, request("cursor-hide-suite-book-ee94.ohlalasalonstudio.pages.dev")), true);
});

test("an explicit flag wins", () => {
  assert.equal(suiteBookEnabled({ SUITE_BOOK_ENABLED: "off", CF_PAGES_BRANCH: "feature" }, request("example.pages.dev")), false);
  assert.equal(suiteBookEnabled({ SUITE_BOOK_ENABLED: "on", CF_PAGES_BRANCH: "main" }, request("ohlalasalonstudio.com")), true);
});
