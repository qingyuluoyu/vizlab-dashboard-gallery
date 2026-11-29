import { expect, test } from '@playwright/test';
import { trackWebGLDraws } from './webgl-draws.mjs';

test('持续绘制实时画面跨过短时卡顿，超长阻塞后才回退', async ({ page }) => {
  await trackWebGLDraws(page);
  await page.addInitScript(() => {
    const nextFrame = window.requestAnimationFrame.bind(window);
    let previousNative;
    let previousStamp;
    let offset = 0;
    let pending = [];
    window.setFrameIntervals = (intervals) => (pending = intervals);
    window.pendingFrameIntervals = () => pending.length;
    window.requestAnimationFrame = (callback) =>
      nextFrame((stamp) => {
        if (stamp !== previousNative) {
          if (pending.length && previousStamp !== undefined) {
            offset = Math.max(offset, previousStamp + pending.shift() - stamp);
          }
          previousNative = stamp;
          previousStamp = stamp + offset;
        }
        callback(previousStamp);
      });
  });
  await page.goto('/wangshu-station.html?quality=full&t=7.45');
  const station = page.locator('#station');
  const canvas = page.locator('#scene canvas');
  await expect(station).toHaveAttribute('data-renderer', 'webgl');
  const draws = () => canvas.evaluate((node) => window.presentedDraws(node));
  const previous = await draws();
  await page.evaluate(() => {
    window.setFrameIntervals([450, 450, 450, 450, 450]);
    document.getElementById('play').click();
  });
  await page.waitForFunction(() => window.pendingFrameIntervals() === 0);
  await expect(station).toHaveAttribute('data-renderer', 'webgl', { timeout: 1000 });
  await expect.poll(draws).toBeGreaterThan(previous);

  await page.evaluate(() => window.setFrameIntervals(Array(9).fill(800)));
  await expect(station).toHaveAttribute('data-renderer', 'fallback');
  await expect(page.locator('#render-status')).toContainText('实时渲染过慢');
  await expect(page.locator('.poster')).toBeVisible();
});

test('station fills the viewport and its camera, train and instruments share the arrival clock', async ({
  page,
}) => {
  test.setTimeout(100000);
  await page.setViewportSize({ width: 960, height: 600 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/wangshu-station.html?t=7.45&quality=full');
  await expect(page.locator('#station')).toHaveAttribute('data-renderer', 'webgl', {
    timeout: 75000,
  });
  const canvas = page.locator('#scene canvas');
  expect(await canvas.boundingBox()).toEqual({
    x: 0,
    y: 0,
    width: 960,
    height: 600,
  });
  expect(await canvas.evaluate((node) => node.width * node.height)).toBeLessThanOrEqual(192000);
  await expect(page.locator('#speed')).toHaveText('28.1');
  await expect(page.locator('#remaining')).toHaveText('30.2');

  await expect(page.locator('footer, .transport')).toHaveCount(0);
  expect(
    await page.locator('.mast-art img').evaluate((img) => img.complete && img.naturalWidth > 0),
  ).toBe(true);
  const nav = page.getByRole('navigation', { name: '镜头导航' });
  await expect(nav.getByRole('button')).toHaveCount(4);
  const geometry = await page.evaluate(() => {
    const rects = (selector) =>
      [...document.querySelectorAll(selector)].map((el) => {
        const box = el.getBoundingClientRect();
        return [box.top, box.bottom];
      });
    const bounds = document.querySelector('#shots').getBoundingClientRect();
    return {
      left: rects('.left-column section'),
      right: rects('.right-column section'),
      center: bounds.left + bounds.width / 2,
    };
  });
  expect(geometry.left).toEqual(geometry.right);
  expect(geometry.center).toBeCloseTo(480);
  await expect(page.locator('#deceleration')).toHaveText('1.07');
  await expect(page.locator('#brake-bars rect')).toHaveCount(26);
  for (const [label, clock] of [
    ['穹顶俯览', '00:00.0'],
    ['站台跟拍', '00:05.0'],
    ['车窗侧移', '00:10.8'],
    ['车头环绕', '00:14.5'],
  ]) {
    const button = nav.getByRole('button', { name: '切换至' + label });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#elapsed')).toHaveText(clock);
  }
  await expect(page.locator('#scan')).toHaveText('74%');
  await page.getByRole('button', { name: '自由观察' }).click();
  await expect(page.locator('#orbit')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#orbit')).toHaveAttribute('aria-pressed', 'false');
  const slider = page.getByRole('slider', { name: '在速度曲线上回看进站' });
  await slider.fill('18');
  await expect(page.locator('#speed')).toHaveText('0.0');
  await expect(page.locator('#travelled')).toHaveText('112.0');
  await expect(page.locator('#motion')).toHaveText('已停稳');
  await expect(page.locator('#scan')).toHaveText('100%');
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await expect(page.locator('#elapsed')).not.toHaveText('00:18.0');
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  expect(errors).toEqual([]);
});

test('software rendering opens the lightweight station before loading the model', async ({
  page,
}) => {
  const modelRequests = [];
  page.on('request', (request) => {
    if (/wangshu-station\.[a-f\d]{16}\.gz$/.test(new URL(request.url()).pathname))
      modelRequests.push(request.url());
  });
  await page.goto('/wangshu-station.html?t=7.45');
  await expect(page.locator('#render-status')).toContainText('轻量模式', { timeout: 5000 });
  await expect(page.locator('#scene canvas')).toHaveCount(0);
  await expect(page.locator('.poster')).toBeVisible();
  await expect(page.getByRole('link', { name: '启用实时三维' })).toHaveAttribute(
    'href',
    /quality=full/,
  );
  await page.getByRole('button', { name: '切换至穹顶俯览' }).click();
  await expect(page.locator('#remaining')).toHaveText('112.0');
  expect(modelRequests).toEqual([]);
});

test('offline mobile view keeps its poster, controls and readings if WebGL is unavailable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  });
  await page.goto('/standalone/wangshu-station.html');
  await expect(page.locator('#station')).toHaveAttribute('data-renderer', 'fallback');
  await expect(page.locator('#render-status')).toContainText('静态场景');
  await expect(page.getByRole('button', { name: '播放', exact: true })).toBeVisible();
  expect(
    await page.locator('.poster').evaluate((image) => image.complete && image.naturalWidth > 0),
  ).toBe(true);
  await expect(page.locator('#instruments')).toBeHidden();
  await expect(page.getByRole('navigation', { name: '镜头导航' }).getByRole('button')).toHaveCount(
    4,
  );
  await page.getByRole('button', { name: '更多操作' }).click();
  await expect(page.getByRole('button', { name: '打开环境音' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '更多操作' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await page.getByRole('button', { name: '展开仪表' }).click();
  await expect(page.locator('#instruments')).toBeVisible();
  await page.getByRole('slider').fill('19');
  await expect(page.locator('#remaining')).toHaveText('0.0');
  await page.getByRole('button', { name: '切换至穹顶俯览' }).click();
  await expect(page.locator('#speed')).toHaveText('46.1');
  await expect(page.locator('#remaining')).toHaveText('112.0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.setViewportSize({ width: 701, height: 521 });
  await expect(page.locator('#instruments')).toBeVisible();
  const clipped = await page
    .locator('.column section')
    .evaluateAll((cards) => cards.some((card) => card.scrollHeight > card.clientHeight + 2));
  expect(clipped).toBe(false);
});
