import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getScenarioClient } from 'lib/api/axios';
import { EnergyHubButton } from './energy-hub';
import { EnergyHubGraph, quantity, selectionFocus } from './energy-hub-graph';
import { layout } from './energy-hub-layout';

vi.mock('lib/api/axios', () => ({ getScenarioClient: vi.fn() }));

const date = '2020-01-01 00:00:00';
const node = (id, kind, family) => ({ id, kind, family });
// The backend sends each flow's family and colour (see plot_colours.py).
const families = {
  GRID: 'Electricity',
  electricity: 'Electricity',
  space_cooling: 'Cooling',
  'condenser heat': 'Heat',
};
const edge = (source, target, carrier) => ({
  source,
  target,
  carrier,
  family: families[carrier],
});

it('shares the electricity feed and preserves the scope of a separate purchase meter', () => {
  const nodes = [
    node('grid', 'input'),
    node('electricity-bus', 'junction', 'Electricity'),
    node('electricity', 'service'),
    node('fan', 'equipment'),
    node('hp', 'equipment'),
  ];
  const purchase = edge('grid', 'electricity-bus', 'GRID');
  const edges = [
    purchase,
    edge('electricity-bus', 'electricity', 'electricity'),
    edge('electricity-bus', 'fan', 'electricity'),
    edge('grid', 'hp', 'GRID'),
  ];
  const unmetered = layout(nodes, edges);
  expect(unmetered.trunks).toHaveLength(1);
  expect(unmetered.routes.map((e) => e.source)).toEqual([
    'grid',
    'grid',
    'grid',
  ]);

  const meter = { column: 'E_sys_GRID_kWh', value: 0 };
  const metered = layout(nodes, [{ ...purchase, meter }, ...edges.slice(1)]);
  expect(metered.positions.has('electricity-bus')).toBe(true);
  expect(metered.routes.filter((e) => e.meter)).toMatchObject([
    { source: 'grid', target: 'electricity-bus', meter },
  ]);

  // With one consumer the metered feed is one plain line, without a dot.
  const load = { column: 'E_sys_kWh', value: 0 };
  const plain = layout(nodes, [
    { ...purchase, meter },
    { ...edges[1], meter: load },
    edges[3],
  ]);
  expect(plain.positions.has('electricity-bus')).toBe(false);
  expect(plain.routes[0]).toMatchObject({
    source: 'grid',
    target: 'electricity',
    meter: load,
  });
  expect(plain.routes[0].records).toHaveLength(3);
});

it('centres cooling on the right face and condenser heat on the bottom face in either edge order', () => {
  const nodes = [
    node('chiller', 'equipment'),
    node('tower', 'equipment'),
    node('cooling', 'service'),
  ];
  const heat = edge('chiller', 'tower', 'condenser heat');
  const cold = edge('chiller', 'cooling', 'space_cooling');
  for (const edges of [
    [heat, cold],
    [cold, heat],
  ]) {
    const { positions, routes } = layout(nodes, edges);
    const ch = positions.get('chiller'),
      tower = positions.get('tower'),
      cooling = positions.get('cooling');
    const y = ch.y + ch.height / 2;
    expect(cooling.y + cooling.height / 2).toBe(y);
    expect(routes.find((e) => e.target === 'cooling').path).toBe(
      `M ${ch.x + ch.width} ${y} H ${cooling.x}`,
    );
    expect(routes.find((e) => e.target === 'tower').path).toBe(
      `M ${ch.x + ch.width / 2} ${ch.y + ch.height} V ${tower.y}`,
    );
  }
});

it('draws one receiving arrow for multiple sources of the same carrier, with each reading on its own branch', () => {
  const nodes = [
    node('roof', 'equipment'),
    node('wall', 'equipment'),
    node('generation', 'service'),
  ];
  const edges = ['roof', 'wall'].map((source, index) => ({
    ...edge(source, 'generation', 'electricity'),
    meter: { value: index },
  }));
  const { routes, trunks } = layout(nodes, edges);
  expect(trunks.filter((t) => t.arrow)).toHaveLength(1);
  expect(routes.map((e) => e.arrow)).toEqual([false, false]);
  expect(routes.map((e) => e.records[0])).toEqual(edges);
  expect(routes[0].path).not.toBe(routes[1].path);
});

function graph(name, value, time = date) {
  const meter =
    value == null
      ? null
      : {
          value,
          date: time,
          unit: 'kWh',
          hour: 1,
          column: 'Qhs_sys_kWh',
          description: 'End-use space heating demand',
          file: `demand/${name}.csv`,
        };
  return {
    name,
    has_results: value != null,
    notes: [],
    nodes: [
      { id: 'gas', kind: 'input', label: 'Gas' },
      { id: 'heat', kind: 'service', label: 'Space heating', meter },
    ],
    edges: [
      {
        source: 'gas',
        target: 'heat',
        carrier: 'space_heating',
        family: 'Heat',
        colour: 'rgb(240,77,91)',
        meter: null,
      },
    ],
  };
}

it('requests the full selection and keeps missing and differently dated loads out of each subtotal', async () => {
  const user = userEvent.setup();
  const dailyGraphs = [
    graph('A', 0),
    graph('B', null),
    graph('C', 5, '2021-01-01 00:00:00'),
  ];
  for (const g of dailyGraphs) {
    for (const { meter } of g.nodes) {
      if (meter)
        Object.assign(meter, {
          values: [meter.value, 12],
          dates: [meter.date, '2020-01-01 01:00:00'],
        });
    }
  }
  const get = vi.fn().mockResolvedValue({ data: { graphs: dailyGraphs } });
  getScenarioClient.mockReturnValue({ get });
  // These example service totals intentionally cover different hours.
  const annualGraphs = [graph('A', 0), graph('B', null), graph('C', 5)];
  annualGraphs.forEach((g) => {
    g.GFA_m2 = 100;
  });
  for (const g of annualGraphs)
    for (const n of g.nodes)
      if (n.meter) {
        Object.assign(n.meter, { hour: null, date: null, year: 2020 });
      }
  get.mockResolvedValueOnce({ data: { graphs: annualGraphs, analyses: [] } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EnergyHubButton buildings={['A', 'B', 'C']} />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Energy Hub' }));
  await screen.findByText('Selected building service loads');
  expect(get.mock.calls[0][1].params.has('hour')).toBe(false);
  expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  await user.click(screen.getByText('Hourly', { exact: true }));
  await screen.findByText('2020-01-01 00:00:00', {
    selector: '.cea-hub-caption span',
  });
  expect(get.mock.lastCall[1].params.get('day')).toBe('1');
  expect(get.mock.calls[0][1].params.getAll('building')).toEqual([
    'A',
    'B',
    'C',
  ]);
  await user.click(screen.getByText('Selected building service loads'));
  const table = within(screen.getByRole('table'));
  expect(table.getAllByText('1 of 3')).toHaveLength(2);
  expect(table.getByText('0 kWh')).toBeInTheDocument();
  expect(table.getByText('5 kWh')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Space heating 0 kWh' }));
  expect(screen.getByText('demand/A.csv')).toBeInTheDocument();
  const selected = within(
    screen.getByRole('region', { name: 'Selected item' }),
  );
  expect(selected.getByText('Qhs_sys_kWh')).toBeInTheDocument();
  expect(screen.getByText('End-use space heating demand')).toBeInTheDocument();
  const button = screen.getByRole('button', { name: 'Space heating 0 kWh' });
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2' } });
  expect(
    await screen.findByRole('button', { name: 'Space heating 12 kWh' }),
  ).toBe(button);
  expect(button).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByText('Per m²', { exact: true }));
  expect(within(button).getByText('120 Wh/m²')).toBeInTheDocument();
  expect(table.getByText('120 Wh/m²')).toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(2);
});

it('normalizes flows by unrounded floor area and weights the selection by covered area', async () => {
  const user = userEvent.setup();
  const graphs = [
    ['A', 0.008, 100.04],
    ['B', 60, 300],
    ['C', 900, null],
    ['D', null, 2000],
  ].map(([name, value, area]) => {
    const g = graph(name, value);
    g.GFA_m2 = area;
    const meter = g.nodes[1].meter;
    if (meter) Object.assign(meter, { year: 2020, hour: null, date: null });
    g.edges[0].meter = meter;
    return g;
  });
  const get = vi.fn().mockResolvedValue({ data: { graphs } });
  getScenarioClient.mockReturnValue({ get });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EnergyHubButton buildings={graphs.map((g) => g.name)} />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Energy Hub' }));
  await screen.findByText('Gross floor area: 100 m²');
  const flow = screen.getByRole('button', {
    name: 'Gas → Space heating, space_heating',
  });
  await user.click(flow);
  await user.click(screen.getByText('Per m²', { exact: true }));
  expect(
    within(flow).getByText('0.00007997 kWh/m²', { selector: 'text' }),
  ).toBeInTheDocument();
  const detail = within(screen.getByRole('region', { name: 'Selected item' }));
  expect(detail.getByText('0.000008 MWh')).toBeInTheDocument();
  expect(detail.getByText('0.00007997 kWh/m²')).toBeInTheDocument();
  await user.click(screen.getByText('Selected building service loads'));
  const table = within(screen.getByRole('table'));
  expect(table.getByText('0.15 kWh/m²')).toBeInTheDocument();
  expect(table.getByText('2 of 4')).toBeInTheDocument();
  await user.click(screen.getByText('Total', { exact: true }));
  expect(table.getByText('0.96 MWh')).toBeInTheDocument();
  expect(table.getByText('3 of 4')).toBeInTheDocument();
  expect(flow).toHaveAttribute('aria-pressed', 'true');
  expect(get).toHaveBeenCalledTimes(1);
});

it('keeps heating and hot water systems and their meters distinct even with an identical model', async () => {
  const user = userEvent.setup();
  const heating = {
    id: 'space_heating:primary',
    kind: 'equipment',
    label: 'Conventional gas boiler',
    description: 'Conventional gas boiler',
    component: 'BO1',
    table: 'BOILERS',
    carrier: 'GAS',
    role: 'Space heating',
    assembly_code: 'HS1',
    ratings: [
      {
        column: 'min_eff_rating',
        label: 'Efficiency',
        value: 0.9,
        format: 'percent',
      },
    ],
  };
  const water = {
    ...heating,
    id: 'hot_water:primary',
    role: 'Domestic hot water',
    assembly_code: 'HW1',
  };
  const nodes = [
    { id: 'fuel', kind: 'input', label: 'Gas' },
    heating,
    water,
    { id: 'space_heating', kind: 'service', label: 'Space heating' },
    { id: 'hot_water', kind: 'service', label: 'Domestic hot water' },
  ];
  const purchase = (target, value, column) => ({
    source: 'fuel',
    target,
    carrier: 'GAS',
    family: 'Fuel',
    colour: 'rgb(174,148,72)',
    meter: { value, column, unit: 'kWh', file: 'building.csv', date, hour: 1 },
  });
  const edges = [
    purchase(heating.id, 7, 'Qhs'),
    purchase(water.id, 0, 'Qww'),
    {
      source: heating.id,
      target: 'space_heating',
      carrier: 'space_heating',
      family: 'Heat',
      flow_label: 'Space heating',
      colour: 'rgb(240,77,91)',
    },
    {
      source: water.id,
      target: 'hot_water',
      carrier: 'hot_water',
      family: 'Heat',
      flow_label: 'Domestic hot water',
      colour: 'rgb(245,131,69)',
    },
  ];
  render(<EnergyHubGraph graph={{ name: 'A', nodes, edges, notes: [] }} />);
  await user.click(screen.getByRole('button', { name: 'Fuel from Gas' }));
  expect(
    within(screen.getByRole('region', { name: 'Selected item' })).getAllByRole(
      'listitem',
    ),
  ).toHaveLength(2);
  const heatingCard = screen.getByRole('button', {
    name: 'BOILERS (BO1) Space heating',
  });
  // The shared line's selected path is drawn thick; Escape and the empty diagram clear it.
  expect(document.querySelector('.cea-hub-trunk-selected')).not.toBeNull();
  await user.keyboard('{Escape}');
  expect(
    screen.queryByRole('region', { name: 'Selected item' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Fuel from Gas' }));
  await user.click(screen.getByLabelText('Energy Hub for A'));
  expect(
    screen.queryByRole('region', { name: 'Selected item' }),
  ).not.toBeInTheDocument();
  expect(
    within(heatingCard).getByText('Conventional gas boiler', {
      selector: 'small',
    }),
  ).toBeInTheDocument();
  // The database efficiency is shown on the card and named in the details.
  expect(within(heatingCard).getByText('Efficiency 90%')).toBeInTheDocument();
  await user.click(heatingCard);
  expect(screen.getByText('HS1')).toBeInTheDocument();
  expect(
    screen.getByText('90% (database column min_eff_rating)'),
  ).toBeInTheDocument();
  expect(screen.queryByText('HW1')).not.toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: 'BOILERS (BO1) Domestic hot water' }),
  );
  expect(screen.getByText('HW1')).toBeInTheDocument();
  await user.click(
    screen.getByRole('button', {
      name: 'Gas → BOILERS (BO1), Domestic hot water, GAS',
    }),
  );
  expect(screen.getByText('Qww')).toBeInTheDocument();
  // Heating and hot water are both heat but keep CEA's separate load colours.
  const legend = within(screen.getByLabelText('Flow legend'));
  expect(legend.getByText('Space heating')).toBeInTheDocument();
  expect(legend.getByText('Domestic hot water')).toBeInTheDocument();
  expect(legend.getByText('Fuel')).toBeInTheDocument();
  expect(
    within(screen.getByRole('region', { name: 'Selected item' })).getByText(
      '0 kWh',
    ),
  ).toBeInTheDocument();
});

it('keeps one unit per view, whatever the size of the value', () => {
  const annual = (value, area) => quantity({ value, unit: 'kWh' }, area);
  const hourly = (value, area) =>
    quantity({ value, unit: 'kWh', hour: 1 }, area);
  expect(annual(90992.1)).toBe('90.99 MWh');
  expect(annual(1219)).toBe('1.219 MWh');
  expect(annual(12345678)).toBe('12,346 MWh');
  expect(annual(0)).toBe('0 MWh');
  expect(annual(90992.1, 1000)).toBe('90.99 kWh/m²');
  expect(hourly(90992.1)).toBe('90,992 kWh');
  expect(hourly(0.5)).toBe('0.5 kWh');
  expect(hourly(0.5, 1000)).toBe('0.5 Wh/m²');
});

it('names a calculated loss with the label the backend sends', async () => {
  const user = userEvent.setup();
  const graph = {
    name: 'A',
    notes: [],
    nodes: [
      { id: 'heat', kind: 'service', label: 'Domestic hot water' },
      {
        id: 'dhw-storage',
        kind: 'equipment',
        label: 'DHW tank',
        has_readings: true,
        meter: {
          value: 5156.94,
          unit: 'kWh',
          file: 'outputs/data/demand/A.csv',
          calculated: true,
          label: 'Tank and distribution loss',
          formula: 'Qww_sys_kWh − Qww_kWh',
        },
      },
    ],
    edges: [
      {
        source: 'dhw-storage',
        target: 'heat',
        carrier: 'hot_water',
        family: 'Heat',
        colour: 'rgb(245,131,69)',
      },
    ],
  };
  render(<EnergyHubGraph graph={graph} />);
  const tank = screen.getByRole('button', { name: /^DHW tank 5.157 MWh/ });
  expect(
    within(tank).getByText('Tank and distribution loss: 5.157 MWh'),
  ).toBeInTheDocument();
  await user.click(tank);
  const detail = within(screen.getByRole('region', { name: 'Selected item' }));
  expect(
    detail.getByText('Calculated tank and distribution loss'),
  ).toBeInTheDocument();
});

it('selects the whole supply path of a chiller through its assembly purchase', () => {
  const green = { family: 'Electricity', colour: 'green' };
  const nodes = [
    node('input:GRID', 'input'),
    { ...node('electricity-bus', 'junction'), ...green },
    node('electricity', 'service'),
    node('heat-pump', 'equipment'),
    node('space_heating', 'service'),
    node('cooling-supply', 'junction'),
    node('chiller', 'equipment'),
    node('tower', 'equipment'),
    node('space_cooling', 'service'),
  ];
  const line = (source, target, carrier, extra = green) => ({
    source,
    target,
    carrier,
    ...extra,
  });
  const edges = [
    line('input:GRID', 'electricity-bus', 'GRID'),
    line('electricity-bus', 'electricity', 'electricity'),
    line('input:GRID', 'heat-pump', 'GRID'),
    line('heat-pump', 'space_heating', 'space_heating', { family: 'Heat' }),
    line('input:GRID', 'cooling-supply', 'GRID'),
    line('cooling-supply', 'chiller', 'GRID'),
    line('cooling-supply', 'tower', 'GRID'),
    line('chiller', 'tower', 'condenser heat', { family: 'Heat rejection' }),
    line('chiller', 'space_cooling', 'space_cooling', { family: 'Cooling' }),
  ];
  const { routes, trunks, positions } = layout(nodes, edges);
  const focus = selectionFocus({
    selected: 'chiller',
    routes,
    trunks,
    positions,
    trunk: null,
  });
  const selected = [...focus.routes].map(
    (i) => `${routes[i].source}>${routes[i].target}`,
  );
  expect(selected.sort()).toEqual(
    [
      'chiller>space_cooling',
      'chiller>tower',
      'cooling-supply>chiller',
      'cooling-supply>tower',
      'input:GRID>cooling-supply',
    ].sort(),
  );
  // The GRID line is thick only from its port down to the chiller's branch.
  const grid = trunks.findIndex((t) => t.node.id === 'input:GRID');
  const [low, high] = focus.trunks.get(grid);
  const branch = routes.find((r) => r.target === 'cooling-supply');
  expect([low, high]).toEqual(
    [trunks[grid].y, branch.tapY].sort((a, b) => a - b),
  );
  expect(high).toBeLessThanOrEqual(trunks[grid].high);
});

it('reads a day again when the hub is reopened, but not for each hour of that day', async () => {
  // The current properties can change without a job, such as by saving a new supply system.
  let load = 10;
  const get = vi.fn((_, { params }) => {
    const day = params.get('day');
    const result = graph('A', load);
    for (const item of [...result.nodes, ...result.edges])
      if (item.meter && day)
        item.meter = {
          ...item.meter,
          values: Array(24).fill(load),
          dates: Array(24).fill(date),
        };
    return Promise.resolve({
      data: { graphs: [result], analyses: [], networks: [] },
    });
  });
  getScenarioClient.mockReturnValue({ get });
  const dayRequests = () =>
    get.mock.calls.filter(([, { params }]) => params.get('day')).length;
  const user = userEvent.setup();
  const client = new QueryClient();
  const openHourly = async () => {
    const view = render(
      <QueryClientProvider client={client}>
        <EnergyHubButton buildings={['A']} />
      </QueryClientProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Energy Hub' }));
    await user.click(await screen.findByText('Hourly'));
    return view;
  };

  const { unmount } = await openHourly();
  await screen.findByText(date, { selector: '.cea-hub-caption span' });
  expect(screen.getAllByText('10 kWh').length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Simulation hour'), {
    target: { value: '2' },
  });
  expect(dayRequests()).toBe(1);

  // jsdom never ends the dialog's closing animation, so unmount it with its cache kept.
  unmount();
  load = 25;
  await openHourly();
  await vi.waitFor(() => expect(dayRequests()).toBe(2));
  expect((await screen.findAllByText('25 kWh')).length).toBeGreaterThan(0);
});

it('keeps the subtotals per m² when the shown building has no floor area', async () => {
  const user = userEvent.setup();
  const graphs = [graph('A', 100), graph('C', 900)];
  for (const { nodes } of graphs)
    for (const { meter } of nodes)
      if (meter) Object.assign(meter, { hour: null, date: null, year: 2020 });
  graphs[0].GFA_m2 = 100;
  getScenarioClient.mockReturnValue({
    get: vi.fn().mockResolvedValue({ data: { graphs, analyses: [] } }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EnergyHubButton buildings={['A', 'C']} />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Energy Hub' }));
  await user.click(await screen.findByText('Per m²', { exact: true }));
  await user.click(screen.getByText('Selected building service loads'));
  const table = within(screen.getByRole('table'));
  const expectSubtotal = () => {
    expect(table.getByText('1 kWh/m²')).toBeInTheDocument();
    expect(table.getByText('1 of 2')).toBeInTheDocument();
  };
  expectSubtotal();

  fireEvent.mouseDown(screen.getByRole('combobox'));
  await user.click(
    await screen.findByText('C', { selector: '.ant-select-item *' }),
  );
  await screen.findByRole('button', { name: 'Space heating 0.9 MWh' });
  expectSubtotal();
  // C's own diagram can only show totals, and says so.
  expect(
    screen.getByText(/No floor area for this building/),
  ).toBeInTheDocument();
  expect(screen.getByText('Per m²', { exact: true })).toBeInTheDocument();
});
