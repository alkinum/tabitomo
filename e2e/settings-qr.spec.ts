import { test, expect } from '@playwright/test';

test('a 320px phone imports a full encrypted settings QR from a simulated camera only once', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/app/translate');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Settings').click();
  await page.locator('#generalModel').fill('qr-audit-model');
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  await button('Export QR code').click();
  const password = page.getByPlaceholder('Enter encryption password');
  await password.fill('  ');
  await expect(button('Generate QR Code')).toBeDisabled();
  await button('Show password').click();
  await expect(password).toHaveAttribute('type', 'text');
  await button('Hide password').click();
  await expect(password).toHaveAttribute('type', 'password');
  await password.fill('test-qr-password');
  await button('Generate QR Code').click();
  await page.getByAltText('Settings QR Code').waitFor();
  await page.evaluate(async () => {
    const image = document.querySelector<HTMLImageElement>('[alt="Settings QR Code"]')!;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1080;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 1080, 1080);
    ctx.imageSmoothingEnabled = false;
    const paint = () => ctx.drawImage(image, 100, 100, 880, 880);
    paint();
    window.setInterval(paint, 125);
    const seen: MediaStream[] = [];
    Object.defineProperty(window, 'qrTestStreams', { value: seen });
    // Keep the same fixture on both attempts. WebKit can replace the mediaDevices
    // wrapper between scans, losing a method patched on the first wrapper.
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      async getUserMedia() {
        const stream = canvas.captureStream(8);
        seen.push(stream);
        return stream;
      },
    } });
    let writes = 0;
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'tabitomo_ai_settings') sessionStorage.setItem('writeCount', String(++writes));
      return original.call(this, key, value);
    };
  });
  await page.getByRole('button', { name: /Back/ }).click();
  await button('Scan QR code').click();
  const cameraTracks = () => page.evaluate(() =>
    (window as unknown as { qrTestStreams: MediaStream[] }).qrTestStreams
      .flatMap(stream => stream.getVideoTracks().map(track => track.readyState)));
  await page.getByPlaceholder('Enter encryption password').fill('wrong-password');
  await button('Start Scanning').click();
  await expect(page.getByText(/Import failed/).first()).toBeVisible({ timeout: 8000 });
  expect(await page.evaluate(() => sessionStorage.getItem('writeCount'))).toBeNull();
  expect(await cameraTracks()).toEqual(['ended']);
  await page.getByPlaceholder('Enter encryption password').fill('test-qr-password');
  await button('Start Scanning').click();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('writeCount')), { timeout: 8000 }).toBe('1');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tabitomo_ai_settings')!).generalAI.modelName)).toBe('qr-audit-model');
  expect(await cameraTracks()).toEqual(['ended', 'ended']);
  expect(errors).toEqual([]);
});
