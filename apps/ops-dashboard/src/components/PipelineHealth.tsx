import { Activity, Cpu, Database, Gauge, Layers } from 'lucide-react';
import type { MetricsPoint, OpsSnapshot } from '../types.js';

interface PipelineHealthProps {
  snapshot: OpsSnapshot | null;
  history: MetricsPoint[];
}

export function PipelineHealth({ snapshot, history }: PipelineHealthProps) {
  const ingested = snapshot?.gateway.ingestedPerSecond ?? 0;
  const processed = snapshot?.processor.processedPerSecond ?? 0;
  const totalLag = snapshot?.processor.consumerLag.totalLag ?? 0;
  const hotLag = snapshot?.processor.consumerLag.emergencyHotPathGroup ?? 0;
  const coldLag = snapshot?.processor.consumerLag.storageColdPathGroup ?? 0;
  const totalProcessed = snapshot?.processor.totalProcessed ?? 0;
  const totalRejected =
    (snapshot?.gateway.totalRejected ?? 0) +
    (snapshot?.processor.totalRejected ?? 0);

  return (
    <section aria-labelledby="pipeline-heading" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2
          id="pipeline-heading"
          className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-300"
        >
          <Activity className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          Saúde do Pipeline (Visão de Engenharia)
        </h2>
        <span className="text-xs text-slate-400">
          Janela em tempo real (últimos 60s)
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Ingestão (Gateway)"
          value={`${ingested.toLocaleString('pt-BR')} msg/s`}
          subtitle={
            snapshot?.gateway.online
              ? `Total aceitas: ${(snapshot.gateway.totalAccepted).toLocaleString('pt-BR')}`
              : 'Gateway offline'
          }
          icon={<Gauge className="h-5 w-5 text-cyan-400" aria-hidden="true" />}
          accentClass="border-cyan-500/25"
        />
        <MetricCard
          title="Processamento (Cold Path)"
          value={`${processed.toLocaleString('pt-BR')} msg/s`}
          subtitle={`Total persistido: ${totalProcessed.toLocaleString('pt-BR')}`}
          icon={<Cpu className="h-5 w-5 text-emerald-400" aria-hidden="true" />}
          accentClass="border-emerald-500/25"
        />
        <MetricCard
          title="Kafka Consumer Lag"
          value={totalLag.toLocaleString('pt-BR')}
          subtitle={`Hot: ${hotLag.toLocaleString('pt-BR')} | Cold: ${coldLag.toLocaleString('pt-BR')}`}
          icon={
            <Layers
              className={`h-5 w-5 ${totalLag > 500 ? 'text-amber-400' : 'text-slate-400'}`}
              aria-hidden="true"
            />
          }
          accentClass={
            totalLag > 500 ? 'border-amber-500/40 bg-amber-950/10' : 'border-slate-800'
          }
        />
        <MetricCard
          title="Flushes & Poison Pills"
          value={`${(snapshot?.processor.totalColdPathFlushes ?? 0).toLocaleString('pt-BR')} lotes`}
          subtitle={`Rejeitadas (Zod): ${totalRejected.toLocaleString('pt-BR')}`}
          icon={<Database className="h-5 w-5 text-violet-400" aria-hidden="true" />}
          accentClass="border-slate-800"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RealtimeChart
          title="Vazão: Ingestão vs. Processamento (msg/s)"
          history={history}
          series={[
            {
              key: 'ingestedPerSecond',
              label: 'Ingestão/s',
              stroke: '#22d3ee',
            },
            {
              key: 'processedPerSecond',
              label: 'Processamento/s',
              stroke: '#34d399',
            },
          ]}
        />
        <RealtimeChart
          title="Kafka Consumer Lag (mensagens pendentes)"
          history={history}
          series={[
            {
              key: 'totalLag',
              label: 'Lag Total',
              stroke: '#fbbf24',
            },
          ]}
        />
      </div>
    </section>
  );
}

interface MetricCardProps {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ReactNode;
  accentClass: string;
}

function MetricCard({
  title,
  value,
  subtitle,
  icon,
  accentClass,
}: MetricCardProps) {
  return (
    <div
      className={`rounded-xl border bg-slate-900/70 p-4 ${accentClass}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400">{title}</span>
        {icon}
      </div>
      <div className="mt-2 font-mono text-2xl font-bold text-white">
        {value}
      </div>
      <div className="mt-1 text-xs text-slate-400">{subtitle}</div>
    </div>
  );
}

interface ChartSeries {
  key: 'ingestedPerSecond' | 'processedPerSecond' | 'totalLag';
  label: string;
  stroke: string;
}

interface RealtimeChartProps {
  title: string;
  history: MetricsPoint[];
  series: ChartSeries[];
}

function RealtimeChart({ title, history, series }: RealtimeChartProps) {
  const width = 560;
  const height = 160;
  const pad = 12;

  const maxVal = Math.max(
    10,
    ...history.flatMap((pt) => series.map((s) => pt[s.key])),
  );

  const buildPoints = (key: ChartSeries['key']): string => {
    if (history.length === 0) {
      return `${pad},${height - pad} ${width - pad},${height - pad}`;
    }
    if (history.length === 1) {
      const y =
        height - pad - ((history[0]![key] / maxVal) * (height - pad * 2));
      return `${pad},${y} ${width - pad},${y}`;
    }
    return history
      .map((pt, idx) => {
        const x = pad + (idx / (history.length - 1)) * (width - pad * 2);
        const y = height - pad - (pt[key] / maxVal) * (height - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
          {title}
        </h3>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: s.stroke }}
                aria-hidden="true"
              />
              {s.label}
            </span>
          ))}
          <span className="font-mono text-slate-500">
            máx: {maxVal.toLocaleString('pt-BR')}
          </span>
        </div>
      </div>

      <svg
        role="img"
        aria-label={title}
        viewBox={`0 0 ${width} ${height}`}
        className="h-40 w-full overflow-visible rounded-lg bg-slate-950/60"
      >
        <line
          x1={pad}
          y1={height / 2}
          x2={width - pad}
          y2={height / 2}
          stroke="#1e293b"
          strokeDasharray="4 4"
        />
        <line
          x1={pad}
          y1={height - pad}
          x2={width - pad}
          y2={height - pad}
          stroke="#1e293b"
        />
        {series.map((s) => (
          <polyline
            key={s.key}
            fill="none"
            stroke={s.stroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={buildPoints(s.key)}
          />
        ))}
      </svg>
    </div>
  );
}
