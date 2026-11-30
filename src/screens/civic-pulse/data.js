/* SPDX-License-Identifier: MIT */
export const services = [
  {
    id: 'water',
    name: '排水管网',
    color: '#58dce6',
    icon: 'water',
    team: '排水设施养护组',
  },
  {
    id: 'roads',
    name: '道路桥梁',
    color: '#75adff',
    icon: 'road',
    team: '道路巡养组',
  },
  {
    id: 'lights',
    name: '公共照明',
    color: '#ffc67a',
    icon: 'light',
    team: '照明运维组',
  },
  {
    id: 'clean',
    name: '市容环卫',
    color: '#8be1ac',
    icon: 'leaf',
    team: '环境作业组',
  },
];

// Fixed replay from 17:00 on the previous day through 16:00 on November 26.
const hourly = [
  1.24, 1.15, 1.06, 0.87, 0.73, 0.55, 0.41, 0.32, 0.26, 0.24, 0.31, 0.43, 0.67, 1.02, 1.47, 1.72,
  2.14, 1.85, 1.51, 1.29, 1.46, 1.68, 1.94, 1.59,
];
export const hourAt = (i) => String((17 + i) % 24).padStart(2, '0') + ':00';
const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

function allocate(total, weights) {
  const weight = sum(weights);
  const exact = weights.map((n) => (total * n) / weight),
    counts = exact.map(Math.floor);
  const order = counts
    .map((_, i) => i)
    .sort((a, b) => exact[b] - counts[b] - (exact[a] - counts[a]));
  const remainder = total - sum(counts);
  for (let i = 0; i < remainder; i++) counts[order[i]]++;
  return counts;
}

export const states = ['待派单', '处置中', '已办结'];
export function clock(minutes) {
  return (
    String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
  );
}

export function createCivicData({ districts, reports: entries }) {
  const records = districts.flatMap((district, d) => {
    const terminals = allocate(district.sensors, [0.34, 0.21, 0.33, 0.12]);
    return district.tickets.map((total, s) => {
      const queued = Math.round(total * (0.016 + ((d + s) % 3) * 0.005));
      const active = Math.round(total * (0.049 + ((d * 3 + s) % 5) * 0.006));
      const done = total - queued - active;
      const online = terminals[s] - Math.round(terminals[s] * (0.009 + ((d + s) % 4) * 0.004));
      const onTime = done - Math.round(done * (0.016 + ((d + 2 * s) % 5) * 0.004));
      const weights = hourly.map((h, i) => h * (1 + 0.21 * Math.sin(i * 0.8 + s * 1.2 + d * 0.55)));
      const inFlow = allocate(total, weights),
        outFlow = allocate(
          done,
          weights.map((h, i) => 0.54 * h + 0.46 * weights[(i + 23) % 24]),
        );
      return {
        d,
        s,
        total,
        queued,
        active,
        done,
        onTime,
        terminals: terminals[s],
        online,
        inFlow,
        outFlow,
      };
    });
  });

  function snapshot(district = -1, service = -1) {
    const inDistrict = records.filter((row) => district < 0 || row.d === district);
    const current = inDistrict.filter((row) => service < 0 || row.s === service);
    const totals = { total: 0, queued: 0, active: 0, done: 0, onTime: 0, terminals: 0, online: 0 };
    const inFlow = Array(24).fill(0),
      outFlow = Array(24).fill(0);
    for (const row of current) {
      for (const key of Object.keys(totals)) totals[key] += row[key];
      for (let i = 0; i < 24; i++) {
        inFlow[i] += row.inFlow[i];
        outFlow[i] += row.outFlow[i];
      }
    }
    const byService = services.map((_, s) =>
      sum(inDistrict.filter((row) => row.s === s).map((row) => row.total)),
    );
    const byDistrict = districts.map((_, d) =>
      sum(
        records
          .filter((row) => row.d === d && (service < 0 || row.s === service))
          .map((row) => row.total),
      ),
    );
    const timely = totals.done ? (100 * totals.onTime) / totals.done : null,
      availability = totals.terminals ? (100 * totals.online) / totals.terminals : null;
    return {
      ...totals,
      health: availability === null || timely === null ? null : 0.6 * availability + 0.4 * timely,
      timely,
      availability,
      byService,
      byDistrict,
      inFlow,
      outFlow,
    };
  }

  const districtIndex = new Map(districts.map(({ id }, index) => [id, index]));
  const serviceIndex = new Map(services.map(({ id }, index) => [id, index]));
  const reports = entries
    .map(({ id, districtId, serviceId, title, receivedAt, assignedAt, closedAt }) => {
      const stages = [receivedAt, assignedAt, closedAt]
        .filter(Boolean)
        .map((time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
      return {
        id,
        title,
        d: districtIndex.get(districtId),
        s: serviceIndex.get(serviceId),
        status: stages.length - 1,
        minute: stages.at(-1),
        stages,
      };
    })
    .sort((a, b) => b.minute - a.minute);
  return { districts, reports, snapshot };
}
