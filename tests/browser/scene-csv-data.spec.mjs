import { expect, test } from '@playwright/test';
import { replaceSceneData } from './scene-data-fixture.mjs';

test.use({ reducedMotion: 'reduce' });

test('wind uses new configuration rows across the selector, capacity and details', async ({
  page,
}) => {
  await replaceSceneData(page, 'wind', (data) => {
    data.units.push({ ...data.units[0], id: 'G1032', capacity: 12, speed: 7.25, day: 19 });
  });
  await page.goto('/wind.html');
  await page.getByRole('combobox', { name: '当前风机：' }).selectOption('G1032');
  await expect(page.locator('#model-state')).toHaveText('12 MW / G1032');
  await expect(page.locator('#energy-day')).toHaveText('19');
  await page.locator('[data-detail="speed"]').click();
  await expect(page.getByRole('dialog')).toContainText('7.25 m/s');
});

test('civic filters configured orders and renders imported titles as text', async ({ page }) => {
  await replaceSceneData(page, 'civic-pulse', (data) => {
    data.reports = [
      {
        id: 'CHECK-01',
        districtId: 'cangshan',
        serviceId: 'lights',
        title: '<b>检修,东侧</b>',
        receivedAt: '15:35',
        assignedAt: '15:48',
        closedAt: '16:00',
      },
    ];
  });
  await page.goto('/civic-pulse.html');
  await expect(page.locator('#tickets')).toHaveText('4,376');
  await page.getByRole('button', { name: /鼓楼区.*件/ }).click();
  await expect(page.locator('#feed')).toContainText('暂无匹配的示例工单');
  await page.getByRole('button', { name: /仓山区.*件/ }).click();
  await page.locator('#feed button').getByText('<b>检修,东侧</b>', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('CHECK-01');
  await expect(dialog).toContainText('照明运维组');
  await expect(dialog).toContainText('已办结');
  await expect(dialog.locator('.steps time')).toHaveText(['15:35', '15:48', '16:00']);
});

test('civic work orders are paginated without losing records or navigation', async ({ page }) => {
  await page.goto('/civic-pulse.html');
  await page.getByRole('button', { name: /查看工单/ }).click();
  const dialog = page.getByRole('dialog');
  const rows = dialog.locator('[data-event]');
  const previous = dialog.getByRole('button', { name: '上一页' });
  const next = dialog.getByRole('button', { name: '下一页' });
  await expect(rows).toHaveCount(50);
  await expect(previous).toBeDisabled();
  const head = await rows.first().getAttribute('data-event');
  await next.click();
  await expect(rows).toHaveCount(22);
  await expect(rows.first()).not.toHaveAttribute('data-event', head);
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(rows.first()).toHaveAttribute('data-event', head);
});
