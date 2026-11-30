import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

test('chili reads uneven plot counts and extra chart years from scene data', async ({ page }) => {
  await page.route('**/chili-monitor.html', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const dataBlock = /(<script id="screen-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
    const match = body.match(dataBlock);
    expect(match, 'scene embeds its editable dataset').not.toBeNull();
    const data = JSON.parse(match[2]);
    const farm = data.companies[0];
    farm.plots.push({
      ...farm.plots[1],
      id: 'jizhou-03',
      name: '冀州三号地块',
      reading: { ...farm.plots[1].reading, soilTemperature: 19.9 },
    });
    data.companies[1].plots.pop();
    data.shipments.push({ year: 2024, inbound: 160, outbound: 48 });
    await route.fulfill({
      response,
      body: body.replace(dataBlock, (_, start, _source, end) => start + JSON.stringify(data) + end),
    });
  });

  await page.goto('/chili-monitor.html');
  const company = page.getByRole('combobox', { name: '企业名称' });
  const plot = page.getByRole('combobox', { name: '地块' });
  const temperature = page.locator('[data-chili-reading="soilTemperature"]');
  await plot.selectOption({ label: '故城一号地块' });
  await expect(company.locator('option:checked')).toHaveText('故城辣椒种植合作社');
  await expect(temperature).toHaveText('24.3');
  await company.selectOption({ label: '衡水辣椒种植基地' });
  await plot.selectOption({ label: '冀州三号地块' });
  await expect(temperature).toHaveText('19.9');
  const chart = page.getByRole('img', { name: '2019年至2024年辣椒出入库货值柱状图' });
  const inbound = chart.locator('[data-chili-bars="inbound"]');
  await expect(inbound.locator('rect')).toHaveCount(6);
  await expect(inbound.locator('title').last()).toHaveText('2024年入库：160亿元');
  const newHeight = Number(await inbound.locator('rect').last().getAttribute('height'));
  const oldHeight = Number(await inbound.locator('rect').nth(2).getAttribute('height'));
  expect(newHeight).toBeGreaterThan(oldHeight);
  await page.getByRole('button', { name: '入库', exact: true }).click();
  await expect(inbound).toHaveClass(/is-muted/);
});

test('chili monitor loads the textured plant and keeps irrigation controls scoped to a plot', async ({
  page,
}) => {
  await page.goto('/chili-monitor.html');
  await expect(page.getByText('模拟数据 · 监控示意', { exact: true })).toBeVisible();

  const plant = page.getByRole('group', { name: /三维辣椒植株/ });
  await expect(plant).toHaveAttribute('data-renderer', 'webgl');
  await expect(plant).toHaveAttribute('data-leaf-texture', 'ready');
  await plant.press('ArrowRight');
  await expect(plant).not.toHaveAttribute('data-yaw', '0.000');
  await plant.press('Home');
  await expect(plant).toHaveAttribute('data-yaw', '0.000');

  const company = page.getByRole('combobox', { name: '企业名称' });
  const plot = page.getByRole('combobox', { name: '地块' });
  const tank = page.getByRole('switch', { name: 'A桶' });
  const soilTemperature = page.locator('[data-chili-reading="soilTemperature"]');

  await expect(tank).toHaveAttribute('aria-checked', 'false');
  await tank.click();
  await expect(tank).toHaveAttribute('aria-checked', 'true');

  await company.selectOption({ label: '故城辣椒种植合作社' });
  await expect(plot.locator('option:checked')).toHaveText('故城一号地块');
  await expect(tank).toHaveAttribute('aria-checked', 'false');
  await plot.selectOption({ label: '故城二号地块' });
  await expect(soilTemperature).toHaveText('25.4');

  await company.selectOption({ label: '衡水辣椒种植基地' });
  await expect(tank).toHaveAttribute('aria-checked', 'true');
  await expect(soilTemperature).toHaveText('26.8');
});
