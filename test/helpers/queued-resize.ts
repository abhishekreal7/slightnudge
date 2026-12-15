import assert from 'node:assert/strict';
import type { Locator, Page, Request, Route } from 'playwright';

export async function exerciseQueuedResize(options: {
  page: Page;
  element: Locator;
  status: Locator;
  reselect: () => Promise<void>;
  drag: (checkWhileHeld: () => Promise<void>, attempt: 1 | 2) => Promise<void>;
}) {
  const { page, element, status, reselect, drag } = options;
  const width = () => element.evaluate(node => node.getBoundingClientRect().width);
  const isResize = (request: Request) => request.method() === 'POST' &&
    new URL(request.url()).pathname === '/api/slightnudge/preview' && request.postDataJSON()?.resizeAxis === 'width';
  const pattern = '**/api/slightnudge/preview';
  const firstGate = Promise.withResolvers<void>();
  const secondGate = Promise.withResolvers<void>();
  const submissions: string[] = [];
  const hold = async (route: Route) => {
    const request = route.request();
    if (isResize(request)) {
      const body = request.postData()!;
      if (!submissions.includes(body)) submissions.push(body);
      await (submissions[0] === body ? firstGate.promise : secondGate.promise);
      if (request.failure()) return;
      try {
        await route.continue();
      } catch (error) {
        // Chromium can retire an intercepted attempt before reporting its timeout.
        if (!(error instanceof Error) || !error.message.includes('Route is already handled!')) throw error;
      }
      return;
    }
    await route.continue();
  };
  await page.route(pattern, hold);
  try {
    const originalWidth = await width();
    const [first] = await Promise.all([
      page.waitForRequest(isResize, { timeout: 30000 }),
      drag(async () => { assert.ok(await width() < originalWidth - 10, 'The first resize responds before release'); }, 1),
    ]);
    await status.filter({ hasText: 'Updating draft' }).first().waitFor({ state: 'attached', timeout: 15000 });
    const firstWidth = await width();
    await reselect();
    let secondWidth = firstWidth;
    await drag(async () => {
      secondWidth = await width();
      assert.ok(Math.abs(secondWidth - firstWidth) > 10, 'The second drag resizes from the first draft geometry before release');
    }, 2);
    assert.equal(submissions.length, 1, 'The second resize waits for the first draft revision');

    const firstResponse = page.waitForResponse(response => isResize(response.request()) && response.request().postData() === first.postData(), { timeout: 45000 });
    const secondRequest = page.waitForRequest(request => isResize(request) && request.postData() !== first.postData(), { timeout: 45000 });
    firstGate.resolve();
    const [second, acceptedFirst] = await Promise.all([secondRequest, firstResponse]);
    const firstDraft = await acceptedFirst.json();
    assert.ok(firstDraft.success && firstDraft.id, firstDraft.error);
    assert.equal(second.postDataJSON().parentPreviewId, firstDraft.id, 'The second resize extends the first draft');
    assert.ok(Math.abs(await width() - secondWidth) < 2, 'Verifying the first draft must keep the newer resize visible');
    const secondResponse = page.waitForResponse(response => isResize(response.request()) && response.request().postData() === second.postData(), { timeout: 45000 });
    secondGate.resolve();
    const secondDraft = await (await secondResponse).json();
    assert.ok(secondDraft.success && secondDraft.id, secondDraft.error);
    return secondWidth;
  } finally {
    firstGate.resolve();
    secondGate.resolve();
    await page.unroute(pattern, hold);
  }
}
