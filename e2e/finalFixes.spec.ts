// System: the final fixes in a real browser. Removing a piece that a saved look uses, the
// "storage full" warning, and the on-device event log behind "How FitCheck is doing".
// The forecast is stubbed, as in flows.spec.ts, so nothing depends on the network.
import { test, expect, type Page } from '@playwright/test';

const iso = (daysAhead: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function stubForecast(page: Page) {
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        daily: {
          time: Array.from({ length: 14 }, (_, i) => iso(i)),
          weather_code: Array(14).fill(1),
          temperature_2m_max: Array(14).fill(20),
          temperature_2m_min: Array(14).fill(12),
          precipitation_probability_max: Array(14).fill(5),
          wind_speed_10m_max: Array(14).fill(8),
        },
      },
    })
  );
}

const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), key);

test.beforeEach(async ({ page }) => {
  await stubForecast(page);
});

test('removing a piece that a saved look uses says so, and takes it out of the look', async ({ page }) => {
  await page.goto('/');
  // A saved look with the Silk Blouse (t1) and the Tailored Trousers (b2).
  await page.evaluate(() => {
    localStorage.setItem('fitcheck-saved', JSON.stringify([{
      id: 'saved-1', outfitId: 'x', occasionId: 'work', occasionLabel: 'Work', name: 'Blouse + Trousers',
      slots: [{ role: 'Top', itemId: 't1' }, { role: 'Bottom', itemId: 'b2' }], savedAt: 1,
    }]));
  });
  await page.reload();

  await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
  await page.getByRole('button', { name: /Silk Blouse/ }).first().click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Silk Blouse is in 1 saved look');
  await page.getByRole('button', { name: 'Remove anyway' }).click();

  const saved = await stored(page, 'fitcheck-saved');
  expect(saved).toHaveLength(1);
  expect(saved[0].slots.map((s: { itemId: string }) => s.itemId)).toEqual(['b2']);
  const wardrobe = await stored(page, 'fitcheck-wardrobe');
  expect(wardrobe.some((i: { id: string }) => i.id === 't1')).toBe(false);
});

test('when storage is full the app says changes are not saved and points to the fix', async ({ page }) => {
  // Make every later wardrobe save fail, the way a full localStorage does.
  await page.addInitScript(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if ((window as unknown as { __full?: boolean }).__full && key.startsWith('fitcheck-wardrobe')) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      return real.call(this, key, value);
    };
  });
  await page.goto('/');
  await page.evaluate(() => ((window as unknown as { __full: boolean }).__full = true));

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /Type what you own/ }).click();
  await page.getByLabel('Your clothes').fill('green linen shirt');
  await page.getByRole('button', { name: /Add 1 piece/ }).click();

  const banner = page.getByTestId('storage-full');
  await expect(banner).toContainText('Not saved.');
  await expect(banner).toContainText('lost if you refresh');
  const events = await stored(page, 'fitcheck-events');
  expect(events.map((e: { name: string }) => e.name)).toContain('storage_full');
});

test('choosing and saving a look is counted in "How FitCheck is doing", on this device only', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Work/ }).first().click();
  await expect(page.getByTestId('look-reason')).toBeVisible();
  await page.getByRole('button', { name: /I'd wear this/ }).click();
  await page.getByRole('button', { name: /Save for later/ }).click();

  const names = (await stored(page, 'fitcheck-events')).map((e: { name: string }) => e.name);
  expect(names).toEqual(expect.arrayContaining(['look_shown', 'look_chosen', 'look_saved']));
  const chosen = (await stored(page, 'fitcheck-events')).find((e: { name: string }) => e.name === 'look_chosen');
  expect(chosen.data).toMatchObject({ rank: 1, occasion: 'work', source: 'occasion' });
  expect(typeof chosen.data.rarelyWorn).toBe('boolean');

  await page.goto('/');
  await page.getByRole('button', { name: 'Profile and settings' }).click();
  const card = page.getByTestId('stats-card');
  await expect(card.getByTestId('stat-top3')).toContainText('1 of 1 (100%)');
  await expect(card).toContainText('never sent anywhere');

  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Export my events (JSON)' }).click();
  expect((await download).suggestedFilename()).toMatch(/^fitcheck-events-khushi-\d{4}-\d{2}-\d{2}\.json$/);

  await card.getByRole('button', { name: 'Clear' }).click();
  await card.getByRole('button', { name: 'Clear stats' }).click();
  await expect(card.getByTestId('stat-top3')).toContainText('none yet');
  expect(await stored(page, 'fitcheck-events')).toEqual([]);
});
