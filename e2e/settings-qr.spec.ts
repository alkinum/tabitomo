import { test, expect } from '@playwright/test';

declare global {
  interface Window {
    allowTestCamera?: () => void;
    stalledCamera?: MediaStreamTrack;
    previewRequested?: boolean;
  }
}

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

test('a delayed camera grant reveals the preview and a stalled first frame releases the camera', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.clock.install();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      async getUserMedia() {
        await new Promise<void>(resolve => { window.allowTestCamera = resolve; });
        const stream = document.createElement('canvas').captureStream();
        window.stalledCamera = stream.getVideoTracks()[0];
        return stream;
      },
    } });
    HTMLMediaElement.prototype.play = function () {
      window.previewRequested = true;
      return new Promise<void>(() => {});
    };
  });
  await page.goto('/app/translate');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Settings').click();
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  await button('Scan QR code').click();
  await page.getByPlaceholder('Enter encryption password').fill('test-qr-password');
  await button('Start Scanning').click();
  await page.waitForFunction(() => !!window.allowTestCamera);
  // A permission prompt can outlive the keyboard and reset the scroll position.
  await page.locator('.settings-dialog-content').evaluate(el => { el.scrollTop = 0; });
  const preview = page.locator('#qr-reader video');
  await expect(preview).not.toBeInViewport();
  await page.clock.fastForward(15000);
  await page.evaluate(() => window.allowTestCamera!());
  await page.waitForFunction(() => window.previewRequested);
  await expect(preview).toBeInViewport({ ratio: 0.9 });
  expect(await page.evaluate(() => window.stalledCamera?.readyState)).toBe('live');
  await page.clock.fastForward(12500);
  await expect(page.getByText(/Camera preview did not start/)).toBeVisible();
  expect(await page.evaluate(() => window.stalledCamera?.readyState)).toBe('ended');
  await expect(button('Start Scanning')).toBeEnabled();
});
