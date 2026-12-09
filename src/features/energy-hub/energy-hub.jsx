import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Spin,
} from 'antd';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getScenarioClient } from 'lib/api/axios';
import {
  scenarioHeaders,
  useActiveScenarioContext,
} from 'lib/api/scenarioContext';
import { useDemoMode } from 'stores/demoStore';
import { EnergyHubGraph, quantity } from './energy-hub-graph';
import './energy-hub.css';

const options = (values) => values.map((value) => ({ value, label: value }));
const meterKey = (item) =>
  item.id ?? JSON.stringify([item.source, item.target, item.carrier]);

const hasFloorArea = (graph) =>
  Number.isFinite(graph?.GFA_m2) && graph.GFA_m2 > 0;

function ServiceTotals({ graphs, readMeter, perArea }) {
  // Combine only the same service, unit and simulation period.
  const totals = new Map();
  for (const graph of graphs) {
    for (const node of graph.nodes) {
      const meter = readMeter(graph.name, node);
      if (node.kind !== 'service' || !meter) continue;
      const { unit, column, value } = meter;
      if (perArea && unit === 'kWh' && !hasFloorArea(graph)) continue;
      const date = meter.year ?? meter.date;
      if (!date) continue;
      const key = JSON.stringify([node.id, date, unit, column]);
      const total = totals.get(key) ?? {
        label: node.label,
        column,
        date,
        hour: meter.hour,
        unit,
        value: 0,
        area: 0,
        count: 0,
      };
      total.value += value;
      if (perArea && unit === 'kWh') total.area += graph.GFA_m2;
      total.count += 1;
      totals.set(key, total);
    }
  }
  if (!totals.size) return null;
  return (
    <details className="cea-hub-totals">
      <summary>Selected building service loads</summary>
      <table>
        <thead>
          <tr>
            <th>Service</th>
            <th>Column</th>
            <th>Period</th>
            <th>{perArea ? 'Energy per gross floor area' : 'Subtotal'}</th>
            <th>Buildings covered</th>
          </tr>
        </thead>
        <tbody>
          {[...totals.entries()].map(([key, row]) => (
            <tr key={key}>
              <td>{row.label}</td>
              <td>{row.column}</td>
              <td>{row.date}</td>
              <td>{quantity(row, row.area)}</td>
              <td>
                {row.count} of {graphs.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function HubView({ buildings, archetype, context }) {
  const [analysis, setAnalysis] = useState('');
  const [network, setNetwork] = useState();
  const [plan, setPlan] = useState('');
  const [hour, setHour] = useState(null);
  const [basis, setBasis] = useState('Total');
  const [active, setActive] = useState();
  const demo = useDemoMode();
  const headers = scenarioHeaders(context);
  const contextKey = [
    'energy-hub',
    demo,
    headers,
    buildings,
    archetype,
    analysis,
    network,
    plan,
  ];
  const day = hour == null ? null : Math.ceil(hour / 24);
  const fetchHub = async (signal, requestedDay) => {
    const params = new URLSearchParams();
    if (archetype) params.set('const_type', archetype);
    else {
      buildings.forEach((b) => params.append('building', b));
      if (requestedDay != null) params.set('day', String(requestedDay));
      if (analysis) params.set('whatif_name', analysis);
      else {
        if (network !== undefined) params.set('network_name', network);
        if (plan) params.set('phasing_plan', plan);
      }
    }
    const { data } = await getScenarioClient().get('/energy-hub/', {
      headers,
      params,
      signal,
    });
    return data;
  };
  const query = useQuery({
    queryKey: [...contextKey, 'annual'],
    queryFn: ({ signal }) => fetchHub(signal, null),
    retry: false,
    placeholderData: keepPreviousData,
  });
  const daily = useQuery({
    queryKey: [...contextKey, 'day', day],
    queryFn: ({ signal }) => fetchHub(signal, day),
    enabled: day != null && !!query.data && !query.isPlaceholderData,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const series = useMemo(
    () =>
      new Map(
        (daily.data?.graphs ?? []).map((g) => [
          g.name,
          new Map(
            [...g.nodes, ...g.edges].map((item) => [
              meterKey(item),
              item.meter,
            ]),
          ),
        ]),
      ),
    [daily.data],
  );
  function readMeter(name, item) {
    if (hour == null) return item.meter;
    const meter = series.get(name)?.get(meterKey(item));
    const index = hour - meter?.hour;
    const value = meter?.values?.[index];
    return value == null
      ? null
      : { ...meter, value, date: meter.dates[index], hour };
  }
  const choices = query.data;
  const data = query.isPlaceholderData ? undefined : query.data;
  const graph = data?.graphs.find((g) => g.name === active) ?? data?.graphs[0];
  const canNormalize = graph?.has_results && hasFloorArea(graph);
  const perArea = canNormalize && basis === 'Per m²';
  const datedMeter =
    graph &&
    [...graph.nodes, ...graph.edges]
      .map((item) => readMeter(graph.name, item))
      .find((m) => m?.date || m?.year);
  const time = datedMeter?.year
    ? `Annual total, ${datedMeter.year}`
    : datedMeter?.date;
  return (
    <>
      <div className="cea-hub-controls">
        {buildings?.length > 1 && (
          <label>
            Building
            <Select
              value={active ?? buildings[0]}
              options={options(buildings)}
              onChange={(name) => {
                setActive(name);
                if (!data?.graphs.find((g) => g.name === name)?.has_results)
                  setHour(null);
              }}
            />
          </label>
        )}
        {!archetype && (
          <>
            {(analysis || choices?.analyses?.length > 0) && (
              <label>
                Supply systems
                <Select
                  value={analysis}
                  onChange={(name) => {
                    setAnalysis(name);
                    setHour(null);
                  }}
                  options={[
                    { value: '', label: 'Current building properties' },
                    ...(choices?.analyses ?? []).map((name) => ({
                      value: name,
                      label: `Final Energy: ${name}`,
                    })),
                  ]}
                />
              </label>
            )}
            {!analysis && choices?.networks?.length > 1 && (
              <label>
                Network
                <Select
                  placeholder="Select a network"
                  value={network ?? choices.network}
                  onChange={(name) => {
                    setNetwork(name);
                    setPlan('');
                    setHour(null);
                  }}
                  options={options(choices.networks)}
                />
              </label>
            )}
            {!analysis && choices?.plans?.length > 0 && (
              <label>
                Phasing plan
                <Select
                  value={plan}
                  onChange={(name) => {
                    setPlan(name);
                    setHour(null);
                  }}
                  options={[
                    { value: '', label: 'Single network' },
                    ...options(choices.plans),
                  ]}
                />
              </label>
            )}
            {(hour !== null || graph?.has_results) && (
              <Segmented
                aria-label="Time period"
                options={['Annual', 'Hourly']}
                value={hour === null ? 'Annual' : 'Hourly'}
                onChange={(period) => setHour(period === 'Annual' ? null : 1)}
              />
            )}
            {hour !== null && (
              <label>
                Simulation hour
                <InputNumber
                  aria-label="Simulation hour"
                  min={1}
                  max={8760}
                  precision={0}
                  value={hour}
                  onChange={(n) => {
                    if (Number.isInteger(n) && n >= 1 && n <= 8760) setHour(n);
                  }}
                />
              </label>
            )}
            {canNormalize && (
              <Segmented
                aria-label="Energy display"
                options={['Total', 'Per m²']}
                value={basis}
                onChange={setBasis}
              />
            )}
          </>
        )}
      </div>
      {(query.isPending || query.isPlaceholderData) && (
        <Spin aria-label="Loading Energy Hub" />
      )}
      {(query.isError || (day != null && daily.isError)) && (
        <Alert
          type="error"
          showIcon
          title="Could not load Energy Hub"
          description={String(
            (query.error ?? daily.error).response?.data?.detail ??
              (query.error ?? daily.error).message,
          )}
        />
      )}
      {graph && (
        <>
          <div className="cea-hub-caption">
            <strong>{graph.name}</strong>
            {Number.isFinite(graph.GFA_m2) && (
              <span>
                Gross floor area:{' '}
                {graph.GFA_m2.toLocaleString('en', {
                  maximumFractionDigits: 1,
                })}{' '}
                m²
              </span>
            )}
            {archetype ? (
              <span>Saved construction type</span>
            ) : (
              time && <span>{time}</span>
            )}
            {day != null && daily.isPending && (
              <Spin size="small" aria-label="Loading hourly readings" />
            )}
          </div>
          {day != null &&
            daily.isSuccess &&
            ![...graph.nodes, ...graph.edges].some((item) =>
              readMeter(graph.name, item),
            ) && (
              <p className="cea-hub-note">
                No published readings for this hour.
              </p>
            )}
          {data.graphs.length > 1 && (
            <ServiceTotals
              graphs={data.graphs}
              readMeter={readMeter}
              perArea={perArea}
            />
          )}
          <EnergyHubGraph
            key={JSON.stringify([graph.name, analysis, network, plan])}
            graph={graph}
            readMeter={(item) => readMeter(graph.name, item)}
            area={perArea ? graph.GFA_m2 : undefined}
          />
        </>
      )}
    </>
  );
}

export function EnergyHubButton({ buildings, archetype, disabled, title }) {
  const [open, setOpen] = useState(false);
  const context = useActiveScenarioContext();
  return (
    <>
      <Button
        size="small"
        disabled={disabled}
        title={title}
        onClick={() => setOpen(true)}
      >
        Energy Hub
      </Button>
      <Modal
        title="Energy Hub"
        open={open}
        onCancel={() => setOpen(false)}
        footer={null}
        width="min(95vw, 1440px)"
        destroyOnHidden
      >
        {open && (
          <HubView
            key={JSON.stringify([context, buildings, archetype])}
            context={context}
            buildings={buildings}
            archetype={archetype}
          />
        )}
      </Modal>
    </>
  );
}
