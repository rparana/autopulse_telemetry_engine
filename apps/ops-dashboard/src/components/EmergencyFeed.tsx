import type { CriticalAlert } from '@autopulse/shared';
import {
  AlertTriangle,
  Flame,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from 'lucide-react';

interface EmergencyFeedProps {
  alerts: CriticalAlert[];
  dispatchingVin: string | null;
  onDispatchRescue: (vin: string) => void;
}

export function EmergencyFeed({
  alerts,
  dispatchingVin,
  onDispatchRescue,
}: EmergencyFeedProps) {
  return (
    <section aria-labelledby="emergency-heading" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2
          id="emergency-heading"
          className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-300"
        >
          <Siren
            className={`h-4 w-4 ${alerts.length > 0 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'}`}
            aria-hidden="true"
          />
          Painel de Emergências (Hot Path)
        </h2>
        <span className="rounded-full border border-slate-800 bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-slate-300">
          {alerts.length} {alerts.length === 1 ? 'ocorrência ativa' : 'ocorrências ativas'}
        </span>
      </div>

      <div aria-live="assertive" aria-atomic="false">
        {alerts.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-500/20 bg-emerald-950/20 px-4 py-3 text-sm text-emerald-200">
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>
              Nenhuma emergência crítica ativa no momento. Monitorando canal{' '}
              <code className="rounded bg-emerald-950/60 px-1.5 py-0.5 text-xs text-emerald-300">
                alerts:critical
              </code>
              .
            </span>
          </div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {alerts.map((alert) => {
              const isAirbag = alert.type === 'AIRBAG_DEPLOYED';
              const isDispatching = dispatchingVin === alert.vin;

              return (
                <li
                  key={alert.eventId}
                  role="alert"
                  className="flex flex-col justify-between gap-4 rounded-xl border border-rose-500/60 bg-gradient-to-br from-rose-950/80 via-rose-950/40 to-slate-900 p-4 shadow-lg shadow-rose-950/30"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="rounded-lg bg-rose-500/20 p-2 text-rose-300">
                        {isAirbag ? (
                          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <Flame className="h-5 w-5" aria-hidden="true" />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-rose-500 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                            {isAirbag ? 'Airbag Acionado' : 'Superaquecimento'}
                          </span>
                          <span className="font-mono text-sm font-semibold text-white">
                            {alert.vin}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-rose-100">{alert.message}</p>
                      </div>
                    </div>
                    <AlertTriangle
                      className="h-5 w-5 shrink-0 text-rose-400"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rose-500/20 pt-3 text-xs text-rose-200/90">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <MapPin className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                        {alert.payload.gps.lat.toFixed(5)}, {alert.payload.gps.lng.toFixed(5)}
                      </span>
                      <span>Motor: {alert.payload.engineTemp.toFixed(1)}°C</span>
                      <span>
                        {new Date(alert.timestamp).toLocaleTimeString('pt-BR')}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDispatchRescue(alert.vin)}
                      disabled={isDispatching}
                      className="inline-flex min-h-9 items-center justify-center rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-950 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isDispatching ? 'Despachando...' : 'Despachar Resgate'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
