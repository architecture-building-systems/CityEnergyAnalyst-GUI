// Colours, flow families and labels come from the CEA backend (plot_colours.py), so the
// diagram matches CEA's plots. The layout only places what it is given.
const isElectricity = (item) => item?.family === 'Electricity';

export const minLayoutWidth = 820;

const rowGap = 30;
const portStep = 18;
const trackStep = 14;

const metered = (e) => e?.has_readings || e?.meter;

// A distribution point with one consumer is only a stretch of that line. One with several
// belongs on the supply rail, unless a separate meter upstream needs its own place.
function busIsInline(bus, incoming, outgoing) {
  if (!bus || incoming.length !== 1 || !outgoing.length || metered(bus))
    return false;
  const supply = incoming[0];
  if (outgoing.length === 1) return true;
  return (
    !metered(supply) && isElectricity(supply) && outgoing.every(isElectricity)
  );
}

function visibleRoutes(nodes, edges) {
  const bus = nodes.find((n) => n.kind === 'junction' && isElectricity(n));
  const incoming = edges.filter((e) => e.target === bus?.id);
  const outgoing = edges.filter((e) => e.source === bus?.id);
  const supply = incoming[0];
  const inline = busIsInline(bus, incoming, outgoing);
  const routes = [];
  for (const edge of edges) {
    if (inline && edge === supply) continue;
    const throughBus = inline && edge.source === bus.id;
    const records = throughBus ? [edge, bus, supply] : [edge];
    if (throughBus && metered(supply) && !metered(edge)) records.reverse();
    routes.push({
      source: throughBus ? supply.source : edge.source,
      target: edge.target,
      carrier: edge.carrier,
      family: edge.family,
      colour: edge.colour,
      meter: edge.meter ?? (throughBus ? supply.meter : null),
      records,
    });
  }
  return { routes, hiddenBus: inline ? bus.id : null };
}

function centerY(node) {
  return node.y + node.height / 2;
}

// A face has its own ports. The order of edges on another face cannot move them.
function attach(node, side, edge, merge) {
  const sockets = node.sides[side];
  // Electricity shares one port whichever carrier supplies it. Other flows, such as
  // the two heat services, keep separate ports.
  const carrier = isElectricity(edge) ? 'Electricity' : edge.carrier;
  let socket = merge && sockets.find((s) => s.merge && s.carrier === carrier);
  if (!socket) {
    socket = { node, side, carrier, merge, edges: [] };
    sockets.push(socket);
  }
  socket.edges.push(edge);
  return socket;
}

function port(socket) {
  const { node, side } = socket;
  const siblings = node.sides[side];
  const offset =
    (siblings.indexOf(socket) - (siblings.length - 1) / 2) * portStep;
  if (side === 'top' || side === 'bottom')
    return {
      x: node.x + node.width / 2 + offset,
      y: node.y + (side === 'bottom' ? node.height : 0),
    };
  return {
    x: node.x + (side === 'right' ? node.width : 0),
    y: centerY(node) + offset,
  };
}

// Concurrent vertical segments get distinct tracks. Disjoint spans can reuse one.
function track(tracks, x, direction, y1, y2) {
  const low = Math.min(y1, y2),
    high = Math.max(y1, y2);
  while (
    tracks.some(
      (t) =>
        Math.abs(t.x - x) < trackStep && low < t.high + 8 && high > t.low - 8,
    )
  )
    x += direction * trackStep;
  tracks.push({ x, low, high });
  return x;
}

function layoutColumns(width) {
  const equipmentWidth = Math.round(width * 0.36);
  return {
    input: {
      x: 6,
      width: 138,
      title: 'Inputs',
      headingOffset: 9,
      anchor: 'start',
    },
    equipment: {
      x: (width - equipmentWidth) / 2,
      width: equipmentWidth,
      title: 'Conversion & storage',
      headingOffset: equipmentWidth / 2,
      anchor: 'middle',
    },
    service: {
      x: width - 134,
      width: 128,
      title: 'End uses',
      headingOffset: 119,
      anchor: 'end',
    },
  };
}

function placeNodes(nodes, routes, hiddenBus, columns, equipmentHeights) {
  const positions = new Map();
  for (const n of nodes) {
    if (n.id === hiddenBus) continue;
    positions.set(n.id, {
      ...n,
      ...(columns[n.kind] ?? columns.equipment),
      records: [n],
      incoming: routes.filter((e) => e.target === n.id),
      outgoing: routes.filter((e) => e.source === n.id),
      inline: n.kind === 'junction',
      sides: { left: [], right: [], top: [], bottom: [] },
      y: 0,
      height: equipmentHeights.get(n.id) ?? 48,
    });
  }
  return positions;
}

// Equipment follows its suppliers, so a chain reads from top to bottom.
function equipmentOrder(shown) {
  const pending = shown.filter((n) => n.kind === 'equipment');
  const equipment = [];
  while (pending.length) {
    const ready = pending.findIndex(
      (n) => !n.incoming.some((e) => pending.some((p) => p.id === e.source)),
    );
    equipment.push(pending.splice(Math.max(0, ready), 1)[0]);
  }
  return equipment;
}

function attachRoutes(routes, positions, equipment) {
  for (const e of routes) {
    const a = positions.get(e.source),
      b = positions.get(e.target);
    const sameColumn = a.kind === 'equipment' && b.kind === 'equipment';
    const vertical =
      sameColumn && equipment.indexOf(b) === equipment.indexOf(a) + 1;
    let targetSide = 'left';
    if (vertical) targetSide = 'top';
    else if (sameColumn) targetSide = 'right';
    e.from = attach(a, vertical ? 'bottom' : 'right', e, !sameColumn);
    e.to = attach(b, targetSide, e, !sameColumn);
  }
}

// A service fed by equipment sits level with the middle of its feeds.
function placeServices(services) {
  let nextTop = 50;
  for (const n of services) {
    if (!n.direct) {
      const sources = n.incoming
        .map((e) => port(e.from).y)
        .sort((a, b) => a - b);
      n.y = sources.length
        ? Math.max(
            nextTop,
            sources[Math.floor(sources.length / 2)] - n.height / 2,
          )
        : nextTop;
    }
    nextTop = Math.max(nextTop, n.y + n.height + 18);
  }
}

function placeInputs(inputs) {
  let nextTop = 50;
  const firstTap = (n) => Math.min(...n.outgoing.map((e) => port(e.to).y));
  for (const n of inputs.sort((a, b) => firstTap(a) - firstTap(b))) {
    n.y = n.outgoing.length
      ? Math.max(nextTop, firstTap(n) - n.height / 2)
      : nextTop;
    nextTop = n.y + n.height + 18;
  }
}

function placeRows(shown, columns, equipment) {
  for (const n of shown) {
    n.portHeight =
      portStep * Math.max(n.sides.left.length, n.sides.right.length);
    n.height = n.inline ? 0 : Math.max(n.height, n.portHeight);
  }
  // Services supplied directly come first, then those fed by equipment, then the rest.
  const serviceOrder = (n) => {
    if (n.direct) return 0;
    return n.incoming.length ? 1 : 2;
  };
  const services = shown
    .filter((n) => n.kind === 'service')
    .sort((a, b) => serviceOrder(a) - serviceOrder(b));
  let y = 50;
  for (const n of [...services.filter((n) => n.direct), ...equipment]) {
    n.y = y;
    y += n.height + rowGap;
  }
  placeServices(services);
  for (const n of shown.filter((n) => n.inline)) {
    const first = n.outgoing[0];
    n.width = 0;
    n.x = columns.equipment.x - (isElectricity(n) ? 82 : 32);
    n.y = first ? port(first.to).y : 50;
  }
  placeInputs(shown.filter((n) => n.kind === 'input'));
}

// Where a line leaves or joins a shared rail.
function tapY(e) {
  const sy = port(e.from).y,
    ty = port(e.to).y;
  if (e.from.edges.length < 2) return sy;
  return e.to.edges.length > 1 ? (sy + ty) / 2 : ty;
}

function trunk(n, s, tracks) {
  const out = s.side === 'right',
    { x, y } = port(s);
  const taps = s.edges.map((e) => e.tapY);
  const low = Math.min(y, ...taps),
    high = Math.max(y, ...taps);
  const direction = out ? 1 : -1;
  s.rail = n.inline
    ? x
    : track(tracks, x + direction * 28, direction, low, high);
  // A junction dot marks a real T. Crossings and elbows have no dot.
  const dots = [...new Set([y, ...taps])].filter(
    (v) =>
      !(n.inline && v === y) &&
      ((v > low && v < high) || (v === y && low < high && taps.includes(v))),
  );
  let stem = null;
  if (x !== s.rail)
    stem = out ? `M ${x} ${y} H ${s.rail}` : `M ${s.rail} ${y} H ${x}`;
  return {
    node: n,
    edges: s.edges,
    out,
    x: s.rail,
    y,
    low,
    high,
    dots,
    colour: s.edges[0].colour,
    family: s.edges[0].family,
    stem,
    arrow: !out && !n.inline,
  };
}

function drawRoute(e, tracks) {
  const a = port(e.from),
    b = port(e.to);
  if (e.from.rail != null) {
    a.x = e.from.rail;
    a.y = e.tapY;
  }
  if (e.to.rail != null) {
    b.x = e.to.rail;
    b.y = e.tapY;
  }
  e.arrow = e.to.rail == null && !e.to.node.inline;
  e.anchor = 'end';
  e.labelX = b.x - 8;
  e.labelY = b.y - 5;
  if (e.from.side === 'bottom') {
    const middle = (a.y + b.y) / 2;
    e.path =
      a.x === b.x
        ? `M ${a.x} ${a.y} V ${b.y}`
        : `M ${a.x} ${a.y} V ${middle} H ${b.x} V ${b.y}`;
    e.anchor = 'start';
    e.labelX = b.x + 6;
    e.labelY = middle - 3;
  } else if (a.y === b.y) {
    e.path = `M ${a.x} ${a.y} H ${b.x}`;
  } else {
    const lane = track(tracks, a.x + 28, 1, a.y, b.y);
    e.path = `M ${a.x} ${a.y} H ${lane} V ${b.y} H ${b.x}`;
    if (e.to.side === 'right') {
      e.anchor = 'start';
      e.labelX = lane + 4;
      e.labelY = a.y - 4;
    }
  }
}

// Steps: columns, node boxes, row order, ports, rows, shared rails, then each line.
export function layout(
  nodes,
  edges,
  equipmentHeights = new Map(),
  width = minLayoutWidth,
) {
  const columns = layoutColumns(width);
  const { routes, hiddenBus } = visibleRoutes(nodes, edges);
  const positions = placeNodes(
    nodes,
    routes,
    hiddenBus,
    columns,
    equipmentHeights,
  );
  const shown = [...positions.values()];
  for (const n of shown)
    n.direct =
      n.kind === 'service' &&
      n.incoming.some((e) => positions.get(e.source).kind !== 'equipment');
  const equipment = equipmentOrder(shown);
  attachRoutes(routes, positions, equipment);
  placeRows(shown, columns, equipment);

  const tracks = [];
  for (const e of routes) e.tapY = tapY(e);
  const trunks = shown.flatMap((n) =>
    [...n.sides.left, ...n.sides.right]
      .filter((s) => s.edges.length > 1)
      .map((s) => trunk(n, s, tracks)),
  );
  for (const e of routes) drawRoute(e, tracks);
  return {
    columns,
    positions,
    routes,
    trunks,
    height: Math.max(110, ...shown.map((n) => n.y + n.height + 14)),
  };
}
