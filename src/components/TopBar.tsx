import { Pause, Play, Radio } from 'lucide-react';
import type { WorkspaceTab } from '../types/wireless';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  isScanning: boolean;
  onToggleScan: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'scanner', label: 'Сканер эфира' },
  { id: 'inspector', label: 'Инспектор' },
  { id: 'decoder', label: 'Декодер' },
  { id: 'agent', label: 'ИИ-Агент' },
];

export function TopBar({ activeTab, onSelectTab, isScanning, onToggleScan }: TopBarProps) {
  return (
    <header className="border-b border-slate-800/90 bg-[#0B0F19] shrink-0">
      <div className="h-14 px-4 lg:px-6 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Brand wordmark */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Radio className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
          <span className="text-base lg:text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            РадиоСпектр
          </span>
        </div>

        {/* Zone 2: Desktop Navigation links */}
        <nav aria-label="Разделы агента" className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative py-2 px-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded ${
                  active ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[1px] h-[2px] bg-cyan-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary Action CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleScan}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              isScanning
                ? 'bg-slate-800 text-slate-100 border border-slate-700 hover:bg-slate-700'
                : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
            }`}
          >
            {isScanning ? (
              <>
                <Pause className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Пауза скана</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Запустить скан</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mobile secondary tab strip so all 4 views are accessible at 390px */}
      <nav
        aria-label="Разделы агента (мобильная навигация)"
        className="md:hidden grid grid-cols-4 border-t border-slate-800/70 bg-[#080B12] px-2"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`py-2.5 text-[11px] font-medium text-center transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'text-cyan-300 border-b-2 border-cyan-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.id === 'scanner' ? 'Сканер' : item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
