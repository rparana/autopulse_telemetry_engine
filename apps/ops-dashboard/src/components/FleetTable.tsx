import { useMemo, useState } from 'react';
import type { VehicleDigitalTwin } from '@autopulse/shared';
import { Car, Search } from 'lucide-react';

interface FleetTableProps {
  twins: VehicleDigitalTwin[];
}

type StatusFilter = 'ALL' | 'CRITICAL' | 'WARNING' | 'NORMAL';

export function FleetTable({ twins }: FleetTableProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const filtered = useMemo(() => {
    const normalized = query.trim().toUpperCase();
    return twins.filter((twin) => {
      if (statusFilter !== 'ALL' && twin.status !== statusFilter) {
        return false;
      }
      if (normalized && !twin.vin.toUpperCase().includes(normalized)) {
        return false;
      }
      return true;
    });
  }, [twins, query, statusFilter]);

  return (
    <section aria-labelledby="fleet-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="fleet-heading"
          className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-300"
        >
          <Car className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          Monitor da Frota (Digital Twin — Redis)
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <label htmlFor="vin-search" className="sr-only">
              Filtrar por VIN
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="vin-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por VIN..."
              className="h-9 rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1">
            {(['ALL', 'CRITICAL', 'WARNING', 'NORMAL'] as const).map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  statusFilter === status
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {status === 'ALL' ? 'Todos' : status}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="fleet-table-caption"
        className="max-h-[420px] overflow-auto rounded-xl border border-slate-800 bg-slate-900/60"
      >
        <table className="w-full border-collapse text-left text-xs">
          <caption id="fleet-table-caption" className="sr-only">
            Estado atual dos veículos conectados armazenado no Digital Twin do Redis
          </caption>
          <thead className="sticky top-0 z-10 bg-slate-900 text-[11px] uppercase tracking-wider text-slate-400 shadow-sm">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                VIN
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Status
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Velocidade
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                RPM
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Motor
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Combustível
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                GPS
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Atualizado
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                  Nenhum veículo encontrado no Redis Digital Twin.
                </td>
              </tr>
            ) : (
              filtered.slice(0, 100).map((twin) => (
                <tr key={twin.vin} className="hover:bg-slate-800/40">
                  <th
                    scope="row"
                    className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-slate-100"
                  >
                    {twin.vin}
                  </th>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={twin.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-200">
                    {twin.speed.toFixed(1)} km/h
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-300">
                    {twin.rpm.toLocaleString('pt-BR')}
                  </td>
                  <td
                    className={`whitespace-nowrap px-4 py-2.5 font-mono ${
                      twin.engineTemp > 115
                        ? 'font-bold text-rose-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {twin.engineTemp.toFixed(1)}°C
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-300">
                    {twin.fuelLevel.toFixed(1)}%
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-400">
                    {twin.gps.lat.toFixed(4)}, {twin.gps.lng.toFixed(4)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-400">
                    {new Date(twin.updatedAt).toLocaleTimeString('pt-BR')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {filtered.length > 100 && (
        <p className="text-right text-xs text-slate-500">
          Exibindo 100 de {filtered.length} veículos. Use a busca por VIN para filtrar.
        </p>
      )}
    </section>
  );
}

function StatusBadge({ status }: { status: VehicleDigitalTwin['status'] }) {
  const styles =
    status === 'CRITICAL'
      ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
      : status === 'WARNING'
        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
        : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300';

  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${styles}`}
    >
      {status}
    </span>
  );
}
