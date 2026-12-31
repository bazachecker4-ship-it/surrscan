import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { PacketLogEntry } from '../types/wireless';

interface EventLogDrawerProps {
  logs: PacketLogEntry[];
  onClear: () => void;
  onInspectHex: (hex: string, protocol: PacketLogEntry['protocol']) => void;
}

export function EventLogDrawer({ logs, onClear, onInspectHex }: EventLogDrawerProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <section
      aria-label="Журнал пакетов и событий"
      className="bg-[#0F141F] border border-slate-800/90 rounded-xl overflow-hidden"
    >
      <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-slate-800/80">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex items-center gap-2 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
        >
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronUp className="w-4 h-4 text-slate-400" aria-hidden="true" />
          )}
          <span>Журнал пакетов и операций ({logs.length})</span>
        </button>

        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Очистить</span>
        </button>
      </div>

      {expanded && (
        <div className="max-h-44 overflow-y-auto divide-y divide-slate-800/60 bg-[#080B12]">
          {logs.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500">Журнал событий пуст</div>
          ) : (
            logs.map((entry) => {
              const timeStr = new Date(entry.timestamp).toLocaleTimeString('ru-RU', {
                hour12: false,
              });
              return (
                <div
                  key={entry.id}
                  className="px-4 py-2 text-xs flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 hover:bg-slate-900/50"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">{timeStr}</span>
                    <span
                      className={`font-mono text-[11px] uppercase shrink-0 ${
                        entry.direction === 'tx'
                          ? 'text-cyan-400'
                          : entry.direction === 'err'
                          ? 'text-rose-400'
                          : entry.direction === 'info'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                      }`}
                    >
                      [{entry.direction}]
                    </span>
                    <span className="font-medium text-slate-200 shrink-0">{entry.deviceName}</span>
                    <span className="text-slate-400 truncate">{entry.summary}</span>
                  </div>

                  {entry.hex && (
                    <button
                      type="button"
                      onClick={() => onInspectHex(entry.hex!, entry.protocol)}
                      className="font-mono text-[11px] text-cyan-400 hover:underline shrink-0 cursor-pointer"
                    >
                      Декодировать HEX
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
