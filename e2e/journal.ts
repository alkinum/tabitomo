import type { Page } from '@playwright/test';

// Read behind the already-enqueued commit, not an arbitrary timeout. The
// immediate-reload checks intentionally do not use this barrier before reload.
export const journal = (page: Page) => page.evaluate(async () => {
  const key = 'tabitomo.journeys.v1';
  const read = () => JSON.parse(localStorage.getItem(key) || '{}');
  return navigator.locks ? navigator.locks.request(key, read) : read();
});
