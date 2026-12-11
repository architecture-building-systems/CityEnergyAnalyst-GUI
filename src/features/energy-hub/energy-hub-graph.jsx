import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { layout, minLayoutWidth } from './energy-hub-layout';

const fmt = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });
// Four significant digits, but never a rounded whole number.
const energyFormat = new Intl.NumberFormat('en', {
  maximumSignificantDigits: 4,
  maximumFractionDigits: 0,
  roundingPriority: 'morePrecision',
});
// A performance value from the component's database row (see `ratings` in the backend).
const ratingValue = ({ value, format }) =>
  format === 'percent' ? `${fmt.format(value * 100)}%` : fmt.format(value);
const rating = (r) => `${r.label} ${ratingValue(r)}`;

// One unit per view: annual MWh or kWh/m², hourly kWh or Wh/m².
export function quantity(meter, area) {
  if (!meter) return null;
  if (meter.unit !== 'kWh') return `${fmt.format(meter.value)} ${meter.unit}`;
  const hourly = meter.hour != null;
  if (area > 0) {
    const intensity = (meter.value * (hourly ? 1000 : 1)) / area;
    return `${energyFormat.format(intensity)} ${hourly ? 'Wh/m²' : 'kWh/m²'}`;
  }
  return hourly
    ? `${energyFormat.format(meter.value)} kWh`
    : `${energyFormat.format(meter.value / 1000)} MWh`;
}

// What a selection is about: the chosen line, shared line or box, and the whole path it
// is part of. A path continues through a junction (such as an assembly's single purchase),
// and a shared line is drawn thick only between its port and the selected branches.
export function selectionFocus({ selected, routes, trunks, positions, trunk }) {
  if (selected == null) return null;
  const focus = {
    routes: new Set(),
    trunks: new Map(),
    nodes: new Set([selected]),
  };
  const junctions = new Set();
  const addRoute = (route) => {
    const index = routes.indexOf(route);
    if (focus.routes.has(index)) return;
    focus.routes.add(index);
    trunks.forEach((t, i) => {
      if (!t.edges.includes(route)) return;
      const span = focus.trunks.get(i) ?? [t.y, t.y];
      focus.trunks.set(i, [
        Math.min(span[0], route.tapY),
        Math.max(span[1], route.tapY),
      ]);
    });
    for (const id of [route.source, route.target]) {
      if (positions.get(id)?.inline && !junctions.has(id)) {
        junctions.add(id);
        routes
          .filter((r) => r.source === id || r.target === id)
          .forEach(addRoute);
      }
    }
  };
  if (trunk) {
    trunk.edges.forEach(addRoute);
    focus.trunks.set(trunks.indexOf(trunk), [trunk.low, trunk.high]);
  } else if (typeof selected === 'number') {
    if (routes[selected]) addRoute(routes[selected]);
  } else if (positions.has(selected)) {
    routes
      .filter((r) => r.source === selected || r.target === selected)
      .forEach(addRoute);
  }
  return focus;
}

function calculatedLabel(meter) {
  if (!meter?.calculated) return 'Published value';
  return meter.label
    ? `Calculated ${meter.label.toLowerCase()}`
    : 'Calculated value';
}

function nodeTitle(node) {
  // Match the table headings in CEA's Database Editor.
  const name = node.table
    ? node.table.toUpperCase().replaceAll('_', ' ')
    : node.label;
  return node.component && node.component !== name
    ? `${name} (${node.component})`
    : name;
}

// One legend entry per family, split by flow when a family uses several colours
// (space heating and domestic hot water are both heat).
function legendEntries(routes) {
  const colours = new Map();
  for (const { family, colour, records } of routes) {
    const byColour = colours.get(family) ?? new Map();
    const label = records[0].flow_label ?? family;
    byColour.set(colour, [...(byColour.get(colour) ?? []), label]);
    colours.set(family, byColour);
  }
  const entries = new Map();
  for (const [family, byColour] of colours) {
    for (const [colour, carriers] of byColour) {
      const name =
        byColour.size > 1 ? [...new Set(carriers)].join(', ') : family;
      entries.set(name, colour);
    }
  }
  return entries;
}

function MeterDetails({ item, building, area }) {
  const meter = item.meter;
  const entries = [
    ['Building / archetype', building],
    ['Flow', item.carrier],
    ['Service assignment', item.role],
    ['Assembly', item.assembly_code],
    ['Component', item.component],
    ['Primary component', !item.component && item.primary_component],
    ['Secondary component', item.secondary_component],
    ['Tertiary component', item.tertiary_component],
    ['Component table', item.table],
    ['Description', item.description],
    ['Type', item.type],
    ...(item.ratings ?? []).map((r) => [
      r.label,
      `${ratingValue(r)} (database column ${r.column})`,
    ]),
    [
      'Supply assembly',
      item.supply &&
        [item.supply, item.supply_description].filter(Boolean).join(': '),
    ],
    ['HVAC controller', item.controller],
    ['Scale', item.scale],
    ['Network', item.network_name],
    ['HVAC', item.hvac],
    ['Terminal', item.terminal],
    [
      'Demand tank volume',
      item.V_tank_m3 != null && `${fmt.format(item.V_tank_m3 * 1000)} L`,
    ],
    ['Sizing source', item.size_file],
    [calculatedLabel(meter), quantity(meter)],
    [
      'Energy per gross floor area',
      area > 0 && meter?.unit === 'kWh' && quantity(meter, area),
    ],
    ['Source file', meter?.file],
    ['Column', meter?.column],
    ['Column description', meter?.description],
    ['Source columns', meter?.source_columns?.join(', ')],
    [
      'Period',
      meter?.year
        ? `Annual total for ${meter.year}`
        : meter &&
          [meter.date, `simulation hour ${meter.hour}`]
            .filter(Boolean)
            .join(', '),
    ],
    [meter?.calculated ? 'Hourly calculation' : 'Conversion', meter?.formula],
  ];
  return (
    <div className="cea-hub-detail" aria-live="polite">
      <strong>{item.label}</strong>
      <dl>
        {entries
          .filter(([, v]) => v != null && v !== '' && v !== false)
          .map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

export function EnergyHubGraph({
  graph,
  readMeter = (item) => item.meter,
  area,
}) {
  const marker = useId().replaceAll(':', '');
  const [selected, setSelected] = useState(null);
  const chart = useRef(null);
  const [width, setWidth] = useState(minLayoutWidth);
  useLayoutEffect(() => {
    // Give wider windows more drawing space while keeping the desktop text at its usual scale.
    const observer = new ResizeObserver(([entry]) => {
      setWidth(
        Math.max(minLayoutWidth, Math.round(entry.contentRect.width / 1.1)),
      );
    });
    observer.observe(chart.current.parentElement);
    return () => observer.disconnect();
  }, []);
  const [equipmentHeights, setEquipmentHeights] = useState(new Map());
  useLayoutEffect(() => {
    // Route arrows to each card's actual border, including when a database name wraps.
    const observer = new ResizeObserver((entries) => {
      setEquipmentHeights((previous) => {
        const measured = new Map(previous);
        for (const { target, borderBoxSize } of entries)
          measured.set(
            target.dataset.nodeId,
            Math.ceil(borderBoxSize[0].blockSize),
          );
        return measured;
      });
    });
    for (const card of chart.current.querySelectorAll('.cea-hub-equipment'))
      observer.observe(card, { box: 'border-box' });
    return () => observer.disconnect();
  }, [graph.nodes]);
  const { columns, positions, routes, trunks, height } = useMemo(
    () => layout(graph.nodes, graph.edges, equipmentHeights, width),
    [graph.nodes, graph.edges, equipmentHeights, width],
  );
  const routeMeter = (edge) =>
    edge.records
      .filter((r) => r.source)
      .map(readMeter)
      .find(Boolean);
  const colours = [...new Set(routes.map((e) => e.colour))];
  const legend = legendEntries(routes);
  const nodeLabels = new Map(
    graph.nodes.map((n) => [
      n.id,
      [nodeTitle(n), n.role].filter(Boolean).join(', '),
    ]),
  );
  const edgeLabel = (e) =>
    nodeLabels.get(e.source) + ' → ' + nodeLabels.get(e.target);
  const active =
    typeof selected === 'number' ? routes[selected] : positions.get(selected);
  const trunk =
    typeof selected === 'string' && selected.startsWith('trunk:')
      ? trunks[Number(selected.slice(6))]
      : null;
  const records = active?.records ?? (active ? [active] : []);
  const focus = selectionFocus({ selected, routes, trunks, positions, trunk });
  useEffect(() => {
    // A refetched graph can have fewer lines than the selected index.
    if (typeof selected === 'number' && !routes[selected]) setSelected(null);
  }, [routes, selected]);
  useEffect(() => {
    if (selected == null) return undefined;
    // Escape clears the selection first; the dialog closes on the next Escape.
    const escape = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setSelected(null);
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [selected]);
  const choose = (key, event) => {
    // Clicking the empty diagram clears the selection.
    event?.stopPropagation();
    setSelected((current) => (current === key ? null : key));
  };
  const keypress = (key) => (event) => {
    if (['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      choose(key);
    }
  };
  return (
    <>
      {graph.notes.map((note) => (
        <p className="cea-hub-note" key={note}>
          {note}
        </p>
      ))}
      <div className="cea-hub-scroll">
        <svg
          ref={chart}
          className="cea-hub-chart"
          viewBox={`0 0 ${width} ${height}`}
          aria-label={`Energy Hub for ${graph.name}`}
          onClick={() => setSelected(null)}
        >
          <defs>
            {colours.map((colour, i) => (
              <marker
                key={colour}
                id={`${marker}-${i}`}
                markerWidth="7"
                markerHeight="7"
                refX="7"
                refY="3.5"
                orient="auto"
                markerUnits="userSpaceOnUse"
              >
                <path d="M0 0 L7 3.5 L0 7 Z" fill={colour} />
              </marker>
            ))}
          </defs>
          {Object.values(columns).map((c) => (
            <text
              className="cea-hub-heading"
              key={c.x}
              x={c.x + c.headingOffset}
              textAnchor={c.anchor}
              y={22}
            >
              {c.title}
            </text>
          ))}
          {trunks.map((trunk, i) => (
            <g
              key={i}
              className="cea-hub-trunk"
              role="button"
              tabIndex="0"
              aria-label={`${trunk.family} ${trunk.out ? 'from' : 'into'} ${nodeTitle(trunk.node)}`}
              aria-pressed={selected === `trunk:${i}`}
              onClick={(event) => choose(`trunk:${i}`, event)}
              onKeyDown={keypress(`trunk:${i}`)}
              stroke={trunk.colour}
              fill="none"
              strokeWidth={selected === `trunk:${i}` ? 3 : 1.4}
              strokeDasharray={
                trunk.family === 'Solar radiation' ? '4 3' : undefined
              }
            >
              <path
                d={`M ${trunk.x} ${trunk.low} V ${trunk.high} ${trunk.stem ?? ''}`}
                stroke="transparent"
                strokeWidth="16"
                strokeDasharray="none"
              />
              <path d={`M ${trunk.x} ${trunk.low} V ${trunk.high}`} />
              {focus?.trunks.has(i) && (
                <path
                  className="cea-hub-trunk-selected"
                  d={`M ${trunk.x} ${focus.trunks.get(i)[0]} V ${focus.trunks.get(i)[1]}`}
                  strokeWidth="3"
                />
              )}
              {trunk.stem && (
                <path
                  d={trunk.stem}
                  strokeWidth={focus?.trunks.has(i) ? 3 : undefined}
                  markerEnd={
                    trunk.arrow
                      ? `url(#${marker}-${colours.indexOf(trunk.colour)})`
                      : undefined
                  }
                />
              )}
              {trunk.dots.map((y) => (
                <circle
                  key={y}
                  cx={trunk.x}
                  cy={y}
                  r="3.3"
                  fill={trunk.colour}
                  stroke="none"
                />
              ))}
            </g>
          ))}
          {routes.map((edge, i) => {
            const original = edge.records[0];
            const meter = routeMeter(edge);
            const label = [edgeLabel(original), edge.carrier]
              .filter(Boolean)
              .join(', ');
            return (
              <g
                key={i}
                className="cea-hub-flow"
                role="button"
                tabIndex="0"
                aria-label={label}
                aria-pressed={selected === i}
                onClick={(event) => choose(i, event)}
                onKeyDown={keypress(i)}
              >
                <title>
                  {label} {quantity(meter, area)}
                </title>
                <path
                  d={edge.path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="16"
                />
                <path
                  d={edge.path}
                  fill="none"
                  stroke={edge.colour}
                  strokeWidth={focus?.routes.has(i) ? 3 : 1.4}
                  strokeDasharray={
                    edge.family === 'Solar radiation' ? '4 3' : undefined
                  }
                  markerEnd={
                    edge.arrow
                      ? `url(#${marker}-${colours.indexOf(edge.colour)})`
                      : 'none'
                  }
                />
                {meter && (
                  <text
                    className="cea-hub-meter"
                    x={edge.labelX}
                    y={edge.labelY}
                    textAnchor={edge.anchor}
                  >
                    {quantity(meter, area)}
                  </text>
                )}
              </g>
            );
          })}
          {[...positions.values()].map((n) => {
            const meter = readMeter(n);
            const title = nodeTitle(n);
            const role = n.role;
            const onIncomingLine =
              meter &&
              n.incoming.some((edge) => {
                const flow = routeMeter(edge);
                return (
                  flow?.column &&
                  flow.column === meter.column &&
                  flow.file === meter.file
                );
              });
            return n.kind === 'junction' ? (
              <g
                key={n.id}
                role="button"
                tabIndex="0"
                className="cea-hub-junction"
                aria-label={n.label}
                aria-pressed={selected === n.id}
                onClick={(event) => choose(n.id, event)}
                onKeyDown={keypress(n.id)}
                transform={`translate(${n.x + n.width / 2},${n.y + n.height / 2})`}
              >
                <circle r="3.3" style={{ fill: n.incoming[0]?.colour }} />
                <title>{n.label}</title>
              </g>
            ) : (
              <foreignObject
                key={n.id}
                x={n.x}
                y={n.y}
                width={n.width}
                height={n.height}
              >
                <button
                  type="button"
                  className={`cea-hub-node cea-hub-${n.kind}`}
                  data-node-id={n.id}
                  style={
                    n.kind === 'equipment'
                      ? { minHeight: n.portHeight }
                      : undefined
                  }
                  data-auto-sized={n.auto_sized || undefined}
                  aria-pressed={selected === n.id}
                  aria-label={[title, role, quantity(meter, area)]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={(event) => choose(n.id, event)}
                  title={[title, n.description, role, n.terminal]
                    .filter(Boolean)
                    .join('\n')}
                >
                  <span>{title}</span>
                  {n.description && <small>{n.description}</small>}
                  {role && <small className="cea-hub-role">{role}</small>}
                  {n.V_tank_m3 != null && (
                    <small>{fmt.format(n.V_tank_m3 * 1000)} L</small>
                  )}
                  {n.ratings?.length > 0 && (
                    <small className="cea-hub-efficiency">
                      {n.ratings.map(rating).join(' · ')}
                    </small>
                  )}
                  {(meter
                    ? !onIncomingLine
                    : n.kind === 'equipment' && n.has_readings) && (
                    <small className="cea-hub-reading">
                      {meter?.label && `${meter.label}: `}
                      {quantity(meter, area)}
                    </small>
                  )}
                </button>
              </foreignObject>
            );
          })}
        </svg>
      </div>
      <div className="cea-hub-legend" aria-label="Flow legend">
        {[...legend].map(([name, colour]) => (
          <span key={name}>
            <i
              style={{
                borderColor: colour,
                borderTopStyle: name === 'Solar radiation' ? 'dashed' : 'solid',
              }}
            />
            {name}
          </span>
        ))}
        {graph.nodes.some((n) => n.auto_sized) && (
          <span>
            <i className="cea-hub-tank-key" />
            Auto-sized in Demand
          </span>
        )}
      </div>
      {graph.ventilation && (
        <details className="cea-hub-note">
          <summary>{graph.ventilation.label}</summary>
          <p>{graph.ventilation.hvac_type_vent}</p>
          {graph.ventilation.description && (
            <p>{graph.ventilation.description}</p>
          )}
        </details>
      )}
      {(trunk || records.length > 0) && (
        <section aria-label="Selected item">
          {trunk && (
            <div className="cea-hub-detail">
              <strong>
                {trunk.out
                  ? `${trunk.family} from ${nodeTitle(trunk.node)}`
                  : `${trunk.family} into ${nodeTitle(trunk.node)}`}
              </strong>
              {trunk.out && readMeter(trunk.node) && (
                <p>Total: {quantity(readMeter(trunk.node), area)}</p>
              )}
              <ul>
                {trunk.edges.map((edge, i) => {
                  const meter = routeMeter(edge);
                  return (
                    <li key={i}>
                      {trunk.out ? 'To ' : 'From '}
                      {nodeLabels.get(trunk.out ? edge.target : edge.source)}
                      {meter && `: ${quantity(meter, area)}`}
                    </li>
                  );
                })}
              </ul>
              {trunk.node.inline &&
                trunk.out &&
                trunk.node.incoming.length === 1 &&
                trunk.node.incoming[0].records
                  .filter((r) => r.source && readMeter(r))
                  .map((r, i) => (
                    <MeterDetails
                      key={i}
                      item={{ ...r, label: edgeLabel(r), meter: readMeter(r) }}
                      building={graph.name}
                      area={area}
                    />
                  ))}
            </div>
          )}
          {records.map((item, i) => (
            <MeterDetails
              key={i}
              item={{
                ...item,
                label: item.source ? edgeLabel(item) : nodeTitle(item),
                meter: readMeter(item),
              }}
              building={graph.name}
              area={area}
            />
          ))}
        </section>
      )}
    </>
  );
}
