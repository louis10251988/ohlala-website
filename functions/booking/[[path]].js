import { notFoundPage, suiteBookEnabled } from "../suite-book-gate.js";

export async function onRequest(context) {
  if (!suiteBookEnabled(context.env, context.request)) return notFoundPage(context);
  if (context.env && context.env.ASSETS) return context.env.ASSETS.fetch(context.request);
  return notFoundPage(context);
}
