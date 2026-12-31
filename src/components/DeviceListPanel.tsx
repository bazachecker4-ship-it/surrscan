import { Bluetooth, Nfc, Search, Star, Wifi } from 'lucide-react';
import type { RadioProtocol, SortField, WirelessDevice } from '../types/wireless';
import { estimateDistanceMeters, rssiToSignalQuality } from '../utils/rfLogic';

interface DeviceListPanelProps {
  devices: WirelessDevice[];
  totalCount: number;
  selectedId: string | null;
  onSelectDevice: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  protocolFilter: RadioProtocol | 'all';
  onChangeProtocol: (p: RadioProtocol | 'all') => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  sortBy: SortField;
  onChangeSort: (s: SortField) => void;
  onPairBluetooth: () => void;
  onScanWebNfc: () => void;
  webBluetoothSupported: boolean;
  webNfcSupported: boolean;
  nfcListening: boolean;
  hardwareNotice: string | null;
}

const PROTOCOL_TABS: Array<{ id: RadioProtocol | 'all'; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'ble', label: 'Bluetooth LE' },
  { id: 'nfc', label: 'NFC' },
  { id: 'wifi', label: 'Wi-Fi' },
];

export function DeviceListPanel({
  devices,
  totalCount,
  selectedId,
  onSelectDevice,
  onToggleFavorite,
  protocolFilter,
  onChangeProtocol,
  searchQuery,
  onChangeSearch,
  sortBy,
  onChangeSort,
  onPairBluetooth,
  onScanWebNfc,
  webBluetoothSupported,
  webNfcSupported,
  nfcListening,
  hardwareNotice,
}: DeviceListPanelProps) {
  return (
    <section
      aria-label="Обнаруженные беспроводные устройства"
      className="bg-[#0F141F] border border-slate-800/90 rounded-xl p-4 flex flex-col gap-3.5"
    >
      {/* Hardware Bridge Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Эфир устройств ({devices.length} / {totalCount})
          </h2>
          <p className="text-xs text-slate-400">
            Выберите устройство для подключения, изучения или декодирования
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPairBluetooth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#080B12] border border-slate-700 text-cyan-300 hover:border-cyan-500/60 hover:bg-cyan-500/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title={
              webBluetoothSupported
                ? 'Подключить реальное Bluetooth LE устройство через браузер'
                : 'Проверить Web Bluetooth API'
            }
          >
            <Bluetooth className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>+ Web Bluetooth</span>
          </button>
          <button
            type="button"
            onClick={onScanWebNfc}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              nfcListening
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-[#080B12] border-slate-700 text-amber-300 hover:border-amber-500/60 hover:bg-amber-500/10'
            }`}
            title={
              webNfcSupported
                ? 'Запустить чтение физической NFC-метки'
                : 'Проверить Web NFC API'
            }
          >
            <Nfc className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{nfcListening ? 'Ожидание NFC...' : '+ Web NFC'}</span>
          </button>
        </div>
      </div>

      {hardwareNotice && (
        <div
          role="status"
          className="text-xs text-amber-200 bg-amber-950/40 border border-amber-800/60 rounded-lg px-3 py-2"
        >
          {hardwareNotice}
        </div>
      )}

      {/* Filters & Search */}
      <div className="flex flex-col gap-2.5">
        <div
          role="tablist"
          aria-label="Фильтр по протоколу"
          className="grid grid-cols-4 gap-1 p-1 bg-[#080B12] border border-slate-800 rounded-lg"
        >
          {PROTOCOL_TABS.map((tab) => {
            const active = protocolFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeProtocol(tab.id)}
                className={`px-2 py-1.5 rounded-md text-xs font-medium text-center transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Поиск MAC, SSID, вендор..."
              aria-label="Поиск устройств по имени, MAC, UID или производителю"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#080B12] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => onChangeSort(e.target.value as SortField)}
            aria-label="Сортировка списка устройств"
            className="px-2.5 py-1.5 text-xs bg-[#080B12] border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer shrink-0"
          >
            <option value="rssi">По сигналу</option>
            <option value="name">По имени</option>
            <option value="lastSeen">По времени</option>
          </select>
        </div>
      </div>

      {/* Device List */}
      <div className="flex flex-col divide-y divide-slate-800/70 max-h-[420px] overflow-y-auto pr-0.5">
        {devices.length === 0 ? (
          <div className="py-10 text-center flex flex-col items-center gap-2">
            <p className="text-sm text-slate-300">Устройства по заданному фильтру не найдены</p>
            <button
              type="button"
              onClick={() => {
                onChangeProtocol('all');
                onChangeSearch('');
              }}
              className="text-xs text-cyan-400 hover:underline cursor-pointer"
            >
              Сбросить фильтры
            </button>
          </div>
        ) : (
          devices.map((dev) => {
            const isSelected = dev.id === selectedId;
            const quality = rssiToSignalQuality(dev.rssi);
            const dist = estimateDistanceMeters(dev.rssi, dev.ble?.txPower ?? -55);

            return (
              <div
                key={dev.id}
                className={`group flex items-center justify-between gap-3 py-2.5 px-2.5 rounded-lg transition-colors ${
                  isSelected
                    ? 'bg-slate-800/75'
                    : 'hover:bg-slate-800/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectDevice(dev.id)}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer focus-visible:outline-none"
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                      dev.protocol === 'ble'
                        ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                        : dev.protocol === 'nfc'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                        : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    }`}
                    aria-hidden="true"
                  >
                    {dev.protocol === 'ble' && <Bluetooth className="w-4 h-4" />}
                    {dev.protocol === 'nfc' && <Nfc className="w-4 h-4" />}
                    {dev.protocol === 'wifi' && <Wifi className="w-4 h-4" />}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100 truncate">
                        {dev.name}
                      </span>
                      {dev.connectionState === 'connected' && (
                        <span className="text-[11px] font-medium text-emerald-400 shrink-0">
                          ● Подключено
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                      <span className="font-mono text-slate-300">{dev.identifier}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{dev.vendor}</span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right font-mono">
                    <div
                      className={`text-xs font-semibold ${
                        quality.tone === 'emerald'
                          ? 'text-emerald-400'
                          : quality.tone === 'cyan'
                          ? 'text-cyan-400'
                          : quality.tone === 'amber'
                          ? 'text-amber-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {dev.rssi} dBm
                    </div>
                    <div className="text-[11px] text-slate-500">~{dist} м</div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleFavorite(dev.id)}
                    aria-label={dev.favorite ? `Убрать ${dev.name} из закреплённых` : `Закрепить ${dev.name}`}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      dev.favorite
                        ? 'text-amber-400 hover:text-amber-300'
                        : 'text-slate-600 hover:text-slate-300'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" fill={dev.favorite ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
