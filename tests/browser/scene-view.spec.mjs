import { test, expect } from '@playwright/test';
import { trackWebGLDraws } from './webgl-draws.mjs';

const surfaces = {
  wind: '.wind-left',
  factory: '.panel-surface',
  population: '.p-panel',
  inspection: '.panel-content',
  agriculture: '.ob-panel',
  industry: '.ob-panel',
  park: '.ob-panel',
  'earth-link': '.stations-panel',
  'aero-lab': '.paint-panel',
  'civic-pulse': '.chart-panel',
  'verdant-lab': '.instrument',
  'chili-monitor': '.chili-irrigation',
  'wangshu-station': '.telemetry',
};

test('场景页面和仪表面板在深色系统中仍以亮色打开', async ({ page }) => {
  test.setTimeout(120000);
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  for (const [id, selector] of Object.entries(surfaces)) {
    expect((await page.goto(`/${id}.html`)).ok(), id).toBe(true);
    await expect(page.locator('html'), id).toHaveCSS('color-scheme', 'light', { timeout: 2000 });
    const panel = page.locator(selector).first();
    await expect(panel, id).toBeVisible();
    const color = await panel.evaluate((node) => getComputedStyle(node).backgroundColor);
    const channels = color.match(/\d+(?:\.\d+)?/g).map(Number);
    expect(Math.min(...channels.slice(0, 3)), id).toBeGreaterThan(185);
    expect(channels[3] ?? 1, id).toBeGreaterThan(0.8);
  }
});

test('窄屏可以在完整画面和可滚动的放大操作之间切换', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/wind.html');
  const stage = page.locator('#wind-screen');
  const width = () => stage.evaluate((node) => node.getBoundingClientRect().width);
  await expect(page.getByRole('button', { name: '查看总览' })).toBeVisible({ timeout: 2000 });
  expect(await width()).toBeGreaterThan(900);
  await page.getByRole('button', { name: '向左查看' }).click();
  await page.locator('#unit-select').selectOption('G1030');
  await expect(page.locator('#unit-name')).toHaveText('G1030');
  await page.getByRole('button', { name: '查看总览' }).click();
  expect(await width()).toBeLessThanOrEqual(390);
});

test('风电在没有三维支持时显示机组图，仍能切换监测数据', async ({ page }) => {
  await page.addInitScript(() => {
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return /webgl/i.test(type) ? null : context.call(this, type, ...args);
    };
  });
  await page.goto('/wind.html');
  const poster = page.getByRole('img', { name: '风机机组静态图' });
  await expect(poster).toBeVisible({ timeout: 2000 });
  const width = await poster.evaluate(async (image) => {
    await image.decode();
    return image.naturalWidth;
  });
  expect(width).toBeGreaterThan(0);
  await expect(page.locator('#wind-wire')).toBeDisabled();
  await page.locator('#unit-select').selectOption('G1030');
  await expect(page.locator('#unit-name')).toHaveText('G1030');
});

test('从磁盘打开的离线展厅可通过卡片进入大屏', async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(new URL('../../dist/standalone/home.html', import.meta.url).href);
  const wind = page.locator('[data-page="wind.html"]');
  await wind.getByRole('button', { name: '打开离线场景' }).click({ timeout: 2000 });
  await expect(page).toHaveURL(/\/standalone\/wind\.html$/);
  await page.locator('#unit-select').selectOption('G1030');
  await expect(page.locator('#unit-name')).toHaveText('G1030');
});

for (const [id, canvas, fallback] of [
  ['wind', '#wind-3d-canvas', '#wind-static'],
  ['factory', '#factory-3d-canvas', '#factory-model'],
  ['population', '#earth-canvas', '#earth-fallback'],
]) {
  test(`${id} 三维中断显示备用画面，上下文恢复后重新绘制`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await trackWebGLDraws(page);
    await page.goto(`/${id}.html`);
    const scene = page.locator(canvas);
    await expect(scene).toBeVisible();
    const presentedDraws = () => scene.evaluate((node) => window.presentedDraws(node));
    await expect.poll(presentedDraws, { timeout: 10000 }).toBeGreaterThan(0);
    const beforeLoss = await scene.evaluate((node) => {
      const gl = node.getContext('webgl2') || node.getContext('webgl');
      const signal = gl.getExtension('WEBGL_lose_context');
      window.restoreScene = () => signal.restoreContext();
      signal.loseContext();
      return window.presentedDraws(node);
    });
    const status = page.getByRole('status').filter({ hasText: '三维渲染中断' });
    await expect(status).toBeVisible({ timeout: 4000 });
    await expect(page.locator(fallback)).toBeVisible();
    if (id === 'wind') {
      await page.locator('#unit-select').selectOption('G1030');
      await expect(page.locator('#unit-name')).toHaveText('G1030');
    } else if (id === 'factory') {
      const button = page.getByRole('button', { name: '日消耗', exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    } else {
      const button = page.locator('[data-history-series="growth"]');
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
    }
    expect(await presentedDraws()).toBe(beforeLoss);
    await page.evaluate(() => window.restoreScene());
    await expect(status).toBeHidden();
    await expect(page.locator(fallback)).toBeHidden();
    await expect(scene).toBeVisible();
    await expect.poll(presentedDraws, { timeout: 10000 }).toBeGreaterThan(beforeLoss);
  });
}
