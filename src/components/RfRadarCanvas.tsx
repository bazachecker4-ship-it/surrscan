import type { WirelessDevice } from '../types/wireless';
import { estimateDistanceMeters } from '../utils/rfLogic';

interface RfRadarCanvasProps {
  devices: WirelessDevice[];
  selectedId: string | null;
  onSelectDevice: (id: string) => void;
  isScanning: boolean;
  sweepAngle: number;
}

const PROTOCOL_COLOR: Record<string, string> = {
  ble: '#06B6D4',
  nfc: '#F59E0B',
  wifi: '#10B981',
};

function stableAngleForId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return ((hash % 360) * Math.PI) / 180;
}

export function RfRadarCanvas({
  devices,
  selectedId,
  onSelectDevice,
  isScanning,
  sweepAngle,
}: RfRadarCanvasProps) {
  const cx = 160;
  const cy = 140;
  const maxRadius = 112;

  const sweepRad = (sweepAngle * Math.PI) / 180;
  const sweepX = cx + Math.cos(sweepRad) * maxRadius;
  const sweepY = cy + Math.sin(sweepRad) * maxRadius;

  // Build 2.4 GHz & 5 GHz channel activity bars for spectrum chart
  const channelActivity = [1, 3, 6, 9, 11, 13, 36, 44, 149].map((ch) => {
    const wifiMatch = devices.filter((d) => d.wifi?.channel === ch);
    const maxRssi = wifiMatch.length ? Math.max(...wifiMatch.map((w) => w.rssi)) : -98;
    const heightPct = Math.max(8, Math.min(100, Math.round(((maxRssi + 100) / 65) * 100)));
    return { ch, count: wifiMatch.length, heightPct, maxRssi };
  });

  return (
    <section
      aria-label="Радар ближней зоны и спектр каналов"
      className="bg-[#0F141F] border border-slate-800/90 rounded-xl p-4 flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Радар эфира (RSSI / Дистанция)</h2>
          <p className="text-xs text-slate-400">
            {isScanning ? 'Активное сканирование диапазонов 13.56 МГц / 2.4 / 5 ГГц' : 'Сканирование приостановлено'}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono text-slate-400 shrink-0">
          <span className="text-cyan-400">● BLE</span>
          <span className="text-amber-400">● NFC</span>
          <span className="text-emerald-400">● Wi-Fi</span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
        {/* SVG Radar */}
        <div className="xl:col-span-7 flex justify-center">
          <svg
            viewBox="0 0 320 280"
            className="w-full max-w-[320px] h-auto select-none"
            data-testid="rf-radar-svg"
            role="img"
            aria-label="Карта радиуса обнаруженных устройств"
          >
            <defs>
              <radialGradient id="radarBg" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#0E2235" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#080B12" stopOpacity="0.9" />
              </radialGradient>
            </defs>

            <circle cx={cx} cy={cy} r={maxRadius} fill="url(#radarBg)" stroke="#1E293B" strokeWidth="1" />
            <circle cx={cx} cy={cy} r={maxRadius * 0.66} fill="none" stroke="#1E293B" strokeDasharray="3 3" />
            <circle cx={cx} cy={cy} r={maxRadius * 0.33} fill="none" stroke="#1E293B" strokeDasharray="3 3" />
            <line x1={cx - maxRadius} y1={cy} x2={cx + maxRadius} y2={cy} stroke="#1E293B" strokeWidth="1" />
            <line x1={cx} y1={cy - maxRadius} x2={cx} y2={cy + maxRadius} stroke="#1E293B" strokeWidth="1" />

            {/* Distance rings labels */}
            <text x={cx + 4} y={cy - maxRadius * 0.33 + 10} fill="#64748B" fontSize="9" fontFamily="JetBrains Mono">
              ~1м
            </text>
            <text x={cx + 4} y={cy - maxRadius * 0.66 + 10} fill="#64748B" fontSize="9" fontFamily="JetBrains Mono">
              ~5м
            </text>
            <text x={cx + 4} y={cy - maxRadius + 11} fill="#64748B" fontSize="9" fontFamily="JetBrains Mono">
              ~20м
            </text>

            {/* Sweep line */}
            {isScanning && (
              <line
                x1={cx}
                y1={cy}
                x2={sweepX}
                y2={sweepY}
                stroke="#06B6D4"
                strokeWidth="1.5"
                strokeOpacity="0.7"
              />
            )}

            {/* Center station */}
            <circle cx={cx} cy={cy} r="4" fill="#E2E8F0" />

            {/* Device blips */}
            {devices.map((dev, index) => {
              const count = Math.max(1, devices.length);
              const angle = (index / count) * Math.PI * 2 - Math.PI / 2 + (stableAngleForId(dev.id) % 0.25);
              const dist = estimateDistanceMeters(dev.rssi, dev.ble?.txPower ?? -55);
              const norm = Math.min(0.88, Math.max(0.22, Math.log10(dist * 5 + 1) / Math.log10(150)));
              const r = norm * maxRadius;
              const x = cx + Math.cos(angle) * r;
              const y = cy + Math.sin(angle) * r;
              const color = PROTOCOL_COLOR[dev.protocol] ?? '#94A3B8';
              const isSelected = dev.id === selectedId;
              const onLeftSide = Math.cos(angle) < -0.15;

              return (
                <g
                  key={dev.id}
                  onClick={() => onSelectDevice(dev.id)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Выбрать ${dev.name} (${dev.rssi} dBm)`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDevice(dev.id);
                    }
                  }}
                >
                  {isSelected && (
                    <circle cx={x} cy={y} r="10" fill="none" stroke={color} strokeWidth="1.5" strokeOpacity="0.85" />
                  )}
                  <circle cx={x} cy={y} r={isSelected ? 5 : 4} fill={color} />
                  <text
                    x={onLeftSide ? x - 7 : x + 7}
                    y={y + 3}
                    textAnchor={onLeftSide ? 'end' : 'start'}
                    fill={isSelected ? '#F8FAFC' : '#94A3B8'}
                    fontSize="9"
                    fontFamily="JetBrains Mono"
                  >
                    {dev.name.slice(0, 10)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Channel Spectrum Analyzer */}
        <div className="xl:col-span-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Загрузка каналов Wi-Fi</span>
            <span className="font-mono text-slate-500">dBm</span>
          </div>
          <div className="h-36 border border-slate-800 bg-[#080B12] rounded-lg p-3 flex items-end justify-between gap-1.5">
            {channelActivity.map((bar) => (
              <div key={bar.ch} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                <div className="w-full flex items-end justify-center h-full">
                  <div
                    className={`w-full max-w-[20px] rounded-t transition-all duration-300 ${
                      bar.count > 0 ? 'bg-emerald-500/80' : 'bg-slate-800/70'
                    }`}
                    style={{ height: `${bar.heightPct}%` }}
                    title={`Канал ${bar.ch}: ${bar.count > 0 ? `${bar.maxRssi} dBm` : 'Свободен'}`}
                  />
                </div>
                <span className="text-[10px] font-mono text-slate-400">{bar.ch}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 text-center">
            <div className="bg-[#080B12] border border-slate-800/80 rounded-lg py-2 px-2">
              <div className="text-[11px] text-slate-400">BLE</div>
              <div className="text-base font-mono font-semibold text-cyan-400">
                {devices.filter((d) => d.protocol === 'ble').length}
              </div>
            </div>
            <div className="bg-[#080B12] border border-slate-800/80 rounded-lg py-2 px-2">
              <div className="text-[11px] text-slate-400">NFC</div>
              <div className="text-base font-mono font-semibold text-amber-400">
                {devices.filter((d) => d.protocol === 'nfc').length}
              </div>
            </div>
            <div className="bg-[#080B12] border border-slate-800/80 rounded-lg py-2 px-2">
              <div className="text-[11px] text-slate-400">Wi-Fi</div>
              <div className="text-base font-mono font-semibold text-emerald-400">
                {devices.filter((d) => d.protocol === 'wifi').length}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
