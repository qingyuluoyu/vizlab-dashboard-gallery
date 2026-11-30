/* SPDX-License-Identifier: MIT */

const cameraLabels = ['闸口', '田间', '灌溉渠'];

function svgElement(tag, attributes, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

function drawShipments(chart, shipments) {
  const rows = [...shipments].sort((a, b) => a.year - b.year);
  const labels = chart.querySelector('[data-chili-years]');
  if (!rows.length) {
    chart.setAttribute('aria-label', '暂无出入库样本');
    labels.append(svgElement('text', { x: 172, y: 88 }, '暂无出入库样本'));
    return;
  }

  const first = rows[0].year;
  const last = rows.at(-1).year;
  chart.setAttribute(
    'aria-label',
    (first === last ? first : `${first}年至${last}`) + '年辣椒出入库货值柱状图',
  );
  const peak = rows.reduce((max, { inbound, outbound }) => Math.max(max, inbound, outbound), 1);
  const base = 10 ** Math.floor(Math.log10(peak / 4));
  const tick = [1, 2, 2.5, 5, 10].find((factor) => factor * base >= peak / 4) * base;
  const bottom = 139;
  const plotHeight = 130;
  const valueLabel = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 8 });
  const grid = chart.querySelector('[data-chili-grid]');
  for (let i = 0; i <= 4; i++) {
    const y = bottom - (i / 4) * plotHeight;
    grid.append(
      svgElement('line', {
        x1: 34,
        x2: 344,
        y1: y,
        y2: y,
        class: i ? 'chili-chart-guide' : 'chili-chart-axis',
      }),
      svgElement(
        'text',
        { x: 30, y: y + 4, class: 'chili-chart-numbers' },
        valueLabel.format(i * tick),
      ),
    );
  }
  const groups = [
    ['outbound', '出库', -1],
    ['inbound', '入库', 1],
  ].map(([key, label, side]) => ({
    key,
    label,
    side,
    group: chart.querySelector(`[data-chili-bars="${key}"]`),
  }));
  const step = 308 / rows.length;
  const width = Math.min(10, step * 0.32);
  const labelInterval = Math.ceil(rows.length / 8);
  rows.forEach((record, index) => {
    const x = 35 + (index + 0.5) * step;
    for (const { key, label, side, group } of groups) {
      const height = (record[key] / (tick * 4)) * plotHeight;
      const bar = svgElement('rect', {
        x: x + (side < 0 ? -1.25 * width : 0.25 * width),
        y: bottom - height,
        width,
        height,
      });
      bar.append(
        svgElement('title', {}, `${record.year}年${label}：${valueLabel.format(record[key])}亿元`),
      );
      group.append(bar);
    }
    if (index % labelInterval === 0 || index === rows.length - 1) {
      labels.append(svgElement('text', { x, y: 158 }, record.year));
    }
  });
}

export function mountChiliPanels(root, { shipments, onSwitch, signal }) {
  const switches = Array.from(root.querySelectorAll('[data-chili-switch]'));
  const readings = root.querySelectorAll('[data-chili-reading]');
  const growth = root.querySelector('.chili-growth');
  const growthValue = root.querySelector('[data-chili-growth]');
  const growthProgress = root.querySelector('.chili-growth-progress');
  const status = root.querySelector('[data-chili-status]');
  const stage = root.querySelector('[data-chili-stage]');
  const camera = root.querySelector('[data-chili-camera]');
  const cameraCaption = root.querySelector('[data-chili-camera-caption]');
  let cameraIndex = 0;
  drawShipments(root.querySelector('.chili-shipments-chart'), shipments);

  function setSwitch(button, enabled) {
    button.setAttribute('aria-checked', String(enabled));
    button.querySelector('strong').textContent = enabled ? '开' : '关';
  }

  for (const button of switches) {
    button.addEventListener(
      'click',
      () => {
        const enabled = button.getAttribute('aria-checked') === 'false';
        setSwitch(button, enabled);
        onSwitch?.(button.dataset.chiliSwitch, enabled);
      },
      { signal },
    );
  }

  for (const button of root.querySelectorAll('[data-chili-series]')) {
    const bars = root.querySelector(`[data-chili-bars='${button.dataset.chiliSeries}']`);
    button.addEventListener(
      'click',
      () => {
        const visible = button.getAttribute('aria-pressed') === 'false';
        button.setAttribute('aria-pressed', String(visible));
        bars.classList.toggle('is-muted', !visible);
      },
      { signal },
    );
  }

  for (const button of root.querySelectorAll('[data-chili-camera-step]')) {
    button.addEventListener(
      'click',
      () => {
        cameraIndex =
          (cameraIndex + Number(button.dataset.chiliCameraStep) + cameraLabels.length) %
          cameraLabels.length;
        camera.dataset.chiliCamera = String(cameraIndex);
        cameraCaption.textContent = `监控${cameraIndex + 1}：${cameraLabels[cameraIndex]}`;
      },
      { signal },
    );
  }

  return {
    update(reading) {
      for (const value of readings) {
        value.textContent = reading?.[value.dataset.chiliReading] ?? '—';
      }

      const value = reading ? Math.min(100, Math.max(0, reading.growth)) : null;
      growthValue.textContent = value?.toFixed(1) ?? '—';
      if (value === null) growth.removeAttribute('aria-valuenow');
      else {
        growth.setAttribute('aria-valuenow', String(value));
      }
      growthProgress.setAttribute('stroke-dasharray', `${value ?? 0} 100`);

      status.textContent = reading?.status ?? '暂无数据';
      stage.textContent = reading?.stage ?? '暂无数据';
      switches.forEach((button, index) => {
        button.disabled = !reading;
        setSwitch(button, reading?.switches[index] === true);
      });
    },
  };
}
