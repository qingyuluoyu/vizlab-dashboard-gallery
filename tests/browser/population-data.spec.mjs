import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('population can add a sample year and plot totals beyond the previous scale', async ({
  page,
}) => {
  await page.route('**/population.html', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const dataBlock = /(<script id="screen-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
    await route.fulfill({
      response,
      body: body.replace(dataBlock, (_, start, source, end) => {
        const data = JSON.parse(source);
        data.annual.push({ year: 2024, genderRatio: 103.4 });
        data.history.push({ year: 2024, population: 600, growth: -0.7 });
        return start + JSON.stringify(data) + end;
      }),
    });
  });
  await page.goto('/population.html');
  await expect(page.locator('#population-date')).toHaveText('2024 年样本');
  const history = page.locator('#history-chart');
  await expect(history.locator('text').filter({ hasText: /^2024$/ })).toBeVisible();
  const barTop = Number(await history.locator('.history-bar').last().getAttribute('y'));
  expect(barTop).toBeGreaterThanOrEqual(27);
  const growth = history.locator('path').last();
  const finalPoint = (await growth.getAttribute('d')).match(/,([\d.-]+)$/);
  expect(Number(finalPoint[1])).toBeLessThanOrEqual(158);
});

test('population sample years control data availability and export', async ({ page }) => {
  await page.goto('/population.html');
  const year = page.getByRole('button', { name: '选择统计年份' });
  const exportButton = page.getByRole('button', { name: '导出省份数据' });
  const apply = page.getByRole('button', { name: '应用设置' });
  const list = page.locator('#province-list');
  await year.click();
  await page.locator('#stat-year').selectOption('2019');
  await page.locator('#stat-mode').selectOption('provinces');
  await apply.click();
  await expect(list).toHaveText('2019 年暂无省级样本');
  await expect(exportButton).toBeDisabled();
  await page.getByRole('button', { name: '展开性别构成' }).click();
  await expect(page.getByRole('dialog')).toContainText('2019年性别比');
  await expect(page.getByRole('dialog')).toContainText('98.21');
  await page.getByRole('button', { name: '关闭弹窗' }).click();

  await year.click();
  await page.locator('#stat-year').selectOption('2022');
  await apply.click();
  await list.getByRole('button', { name: /北京市/ }).click();
  await expect(page.locator('#province-card')).toContainText('2,189');
  const downloadPromise = page.waitForEvent('download');
  await exportButton.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('全国人口统计-2022.csv');
  expect(await readFile(await download.path(), 'utf8')).toContain('"北京市","2189","2022"');
});
