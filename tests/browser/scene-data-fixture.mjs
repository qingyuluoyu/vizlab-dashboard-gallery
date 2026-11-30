import { expect } from '@playwright/test';

export async function replaceSceneData(page, scene, change) {
  await page.route('**/' + scene + '.html', async (route) => {
    const response = await route.fetch();
    const raw = await response.text();
    const block = /(<script id="screen-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
    expect(block.test(raw), scene + ' should include its dataset').toBe(true);
    const body = raw.replace(block, (_, open, source, close) => {
      const data = JSON.parse(source);
      change(data);
      return open + JSON.stringify(data).replaceAll('<', '\\u003c') + close;
    });
    await route.fulfill({ response, body });
  });
}
