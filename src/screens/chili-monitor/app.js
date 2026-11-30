/* SPDX-License-Identifier: MIT */
import { mountChiliPanels } from './panels.js';
import { mountChiliPlant } from './plant.js';

const screen = document.querySelector('#chili-screen');
const plant = document.querySelector('#chili-plant');
const company = document.querySelector('#chili-company');
const plot = document.querySelector('#chili-plot');
const form = document.querySelector('.chili-filters');
const nav = screen.querySelector('.chili-header nav');
const lifecycle = new AbortController();
const { signal } = lifecycle;

const { companies, shipments } = JSON.parse(document.getElementById('screen-data').textContent);
const plots = companies.flatMap(({ id, plots }) =>
  plots.map((plot) => ({
    ...plot,
    companyId: id,
    reading: { ...plot.reading, switches: [...plot.reading.switches] },
  })),
);
const plotById = new Map(plots.map((plot) => [plot.id, plot]));

const switchIndices = { water: 0, tankA: 1, tankB: 2, tankC: 3, tankD: 4 };
const panels = mountChiliPanels(screen, {
  shipments,
  signal,
  onSwitch(key, enabled) {
    const reading = activeReading();
    if (reading) reading.switches[switchIndices[key]] = enabled;
  },
});
window.VizLabRuntime.mountStage(screen, 1651, 953);
const disposePlant = mountChiliPlant(plant, { leafUrl: screen.dataset.leaf });

const options = (hint, entries) => [
  new Option(hint, ''),
  ...entries.map(({ name, id }) => new Option(name, id)),
];

function activeReading() {
  return (plotById.get(plot.value) ?? (company.value === '' ? plots[0] : undefined))?.reading;
}

function updatePlotChoices(selectedId) {
  const choices = company.value
    ? plots.filter(({ companyId }) => companyId === company.value)
    : plots;
  plot.replaceChildren(...options('地块', choices));
  if (company.value && choices.length) {
    plot.options[0].disabled = true;
    plot.value = selectedId ?? choices[0].id;
  }
}

company.replaceChildren(...options('企业名称', companies));
updatePlotChoices();
panels.update(activeReading());

company.addEventListener(
  'change',
  () => {
    updatePlotChoices();
    panels.update(activeReading());
  },
  { signal },
);
plot.addEventListener(
  'change',
  () => {
    const selected = plotById.get(plot.value);
    if (selected && company.value === '') {
      company.value = selected.companyId;
      updatePlotChoices(selected.id);
    }
    panels.update(activeReading());
  },
  { signal },
);
form.addEventListener('submit', (event) => event.preventDefault(), { signal });

const navTargets = {
  industry: '.chili-warehouses',
  trade: '.chili-shipments',
  iot: '.chili-irrigation',
  trace: '.chili-camera',
  research: '.chili-cultivation',
};
nav.addEventListener(
  'click',
  (event) => {
    const button = event.target.closest('[data-nav]');
    if (!button) return;
    for (const item of nav.querySelectorAll('[data-nav]')) {
      item.setAttribute('aria-pressed', String(item === button));
    }
    screen.querySelector('.chili-nav-target')?.classList.remove('chili-nav-target');
    const selector = navTargets[button.dataset.nav];
    if (selector) screen.querySelector(selector)?.classList.add('chili-nav-target');
  },
  { signal },
);

window.VizLabRuntime.onDispose(() => {
  lifecycle.abort();
  disposePlant();
});
