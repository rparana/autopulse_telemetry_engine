import { useCallback, useEffect, useState } from 'react';
import type { CriticalAlert } from '@autopulse/shared';
import {
  AlertOctagon,
  Flame,
  Radio,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { EmergencyFeed } from './components/EmergencyFeed.js';
import { FleetTable } from './components/FleetTable.js';
import { PipelineHealth } from './components/PipelineHealth.js';
import type { MetricsPoint, OpsSnapshot, SimulatorStatus } from './types.js';

const MAX_HISTORY_POINTS = 60;

export function App() {
  const [snapshot, setSnapshot] = useState<OpsSnapshot | null>(null);
  const [history, setHistory] = useState<MetricsPoint[]>([]);
  const [simStatus, setSimStatus] = useState<SimulatorStatus | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [dispatchingVin, setDispatchingVin] = useState<string | null>(null);

  const fetchSimulatorStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/simulator/status');
      if (res.ok) {
        setSimStatus((await res.json()) as SimulatorStatus);
      }
    } catch {
      // Simulator may be offline
    }
  }, []);

  useEffect(() => {
    void fetchSimulatorStatus();
    const timer = setInterval(() => {
      void fetchSimulatorStatus();
    }, 3000);
    return () => clearInterval(timer);
  }, [fetchSimulatorStatus]);

  useEffect(() => {
    const wsUrl = import.meta.env.VITE_OPS_WS_URL as string | undefined;
    const socket = io(wsUrl ?? window.location.origin, {
      path: '/socket.io',
      reconnection: true,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => {
      setWsConnected(true);
    });

    socket.on('disconnect', () => {
      setWsConnected(false);
    });

    socket.on('ops:snapshot', (data: OpsSnapshot) => {
      setSnapshot(data);
      setHistory((prev) => {
        const next: MetricsPoint = {
          label: new Date(data.timestamp).toLocaleTimeString('pt-BR'),
          ingestedPerSecond: data.gateway.ingestedPerSecond,
          processedPerSecond: data.processor.processedPerSecond,
          totalLag: data.processor.consumerLag.totalLag,
        };
        return [...prev.slice(-(MAX_HISTORY_POINTS - 1)), next];
      });
    });

    socket.on('alert:critical', (alert: CriticalAlert) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        const withoutOld = prev.activeAlerts.filter((a) => a.vin !== alert.vin);
        return {
          ...prev,
          activeAlerts: [alert, ...withoutOld],
        };
      });
    });

    socket.on('alert:dispatched', ({ vin }: { vin: string }) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          activeAlerts: prev.activeAlerts.filter((a) => a.vin !== vin),
        };
      });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const triggerScenario = async (
    endpoint: 'accident' | 'overheat' | 'spike',
    label: string,
  ) => {
    try {
      const res = await fetch(`/api/simulator/simulate/${endpoint}`, {
        method: 'POST',
      });
      const data = (await res.json()) as { vin?: string; message?: string };
      if (!res.ok) {
        setActionBanner(data.message ?? `Falha ao executar ${label}`);
        return;
      }
      setActionBanner(
        data.vin
          ? `${label} disparado para o veículo ${data.vin}`
          : `${label} ativado com sucesso`,
      );
      void fetchSimulatorStatus();
    } catch {
      setActionBanner('Simulador offline (verifique a porta 3005)');
    }
  };

  const handleDispatchRescue = async (vin: string) => {
    setDispatchingVin(vin);
    try {
      const res = await fetch(`/api/ops/alerts/${vin}/dispatch`, {
        method: 'POST',
      });
      if (res.ok) {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                activeAlerts: prev.activeAlerts.filter((a) => a.vin !== vin),
              }
            : prev,
        );
        setActionBanner(`Resgate despachado para o veículo ${vin}`);
      }
    } finally {
      setDispatchingVin(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                AutoPulse Ops Center
              </h1>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1">
                  {wsConnected ? (
                    <>
                      <Wifi className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      <span className="text-emerald-300">Tempo Real Conectado</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      <span className="text-amber-300">Reconectando...</span>
                    </>
                  )}
                </span>
                {simStatus && (
                  <span>
                    Frota ativa:{' '}
                    <strong className="font-mono text-slate-200">
                      {simStatus.activeVehicles}/{simStatus.totalFleetSize}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void triggerScenario('accident', 'Acidente')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
            >
              <AlertOctagon className="h-4 w-4" aria-hidden="true" />
              Simular Acidente
            </button>

            <button
              type="button"
              onClick={() => void triggerScenario('overheat', 'Superaquecimento')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/15 px-3 py-1.5 text-xs font-semibold text-orange-200 transition hover:bg-orange-500/25"
            >
              <Flame className="h-4 w-4" aria-hidden="true" />
              Superaquecimento
            </button>

            <button
              type="button"
              onClick={() => void triggerScenario('spike', 'Pico de Tráfego (30s)')}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                simStatus?.spikeMode
                  ? 'border-amber-400 bg-amber-500 text-slate-950 animate-pulse'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              <Zap className="h-4 w-4" aria-hidden="true" />
              {simStatus?.spikeMode
                ? 'Pico Ativo (~4k msg/s)'
                : 'Disparar Pico de Tráfego (30s)'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {actionBanner && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-4 py-2 text-xs text-cyan-200"
          >
            <span>{actionBanner}</span>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="font-semibold text-cyan-300 hover:text-white"
            >
              Fechar
            </button>
          </div>
        )}

        <EmergencyFeed
          alerts={snapshot?.activeAlerts ?? []}
          dispatchingVin={dispatchingVin}
          onDispatchRescue={(vin) => void handleDispatchRescue(vin)}
        />

        <PipelineHealth snapshot={snapshot} history={history} />

        <FleetTable twins={snapshot?.digitalTwins ?? []} />
      </main>
    </div>
  );
}
