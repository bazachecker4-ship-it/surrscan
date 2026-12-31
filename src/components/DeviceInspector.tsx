import { useState } from 'react';
import {
  Activity,
  Binary,
  Bluetooth,
  Bot,
  Download,
  Lock,
  Nfc,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Wifi,
} from 'lucide-react';
import type { WirelessDevice } from '../types/wireless';
import { estimateDistanceMeters, formatDeviceReportMarkdown } from '../utils/rfLogic';

interface DeviceInspectorProps {
  device: WirelessDevice | null;
  onConnectToggle: (deviceId: string) => void;
  onReadCharacteristic: (deviceId: string, serviceUuid: string, charUuid: string) => void;
  onWriteCharacteristic: (
    deviceId: string,
    serviceUuid: string,
    charUuid: string,
    input: string,
    format: 'utf8' | 'hex'
  ) => void;
  onToggleNotify: (deviceId: string, serviceUuid: string, charUuid: string) => void;
  onWriteNfcRecord: (deviceId: string, type: 'url' | 'text', value: string) => void;
  onOpenInDecoder: (hex: string, mode: 'ble-adv' | 'nfc-ndef' | 'wifi-ie') => void;
  onAnalyzeWithAgent: (device: WirelessDevice) => void;
}

export function DeviceInspector({
  device,
  onConnectToggle,
  onReadCharacteristic,
  onWriteCharacteristic,
  onToggleNotify,
  onWriteNfcRecord,
  onOpenInDecoder,
  onAnalyzeWithAgent,
}: DeviceInspectorProps) {
  const [writeTarget, setWriteTarget] = useState<{ serviceUuid: string; charUuid: string } | null>(null);
  const [writeInput, setWriteInput] = useState('STATUS');
  const [writeFormat, setWriteFormat] = useState<'utf8' | 'hex'>('utf8');

  const [ndefType, setNdefType] = useState<'url' | 'text'>('url');
  const [ndefValue, setNdefValue] = useState('https://radio.lab/tag/01');

  if (!device) {
    return (
      <section className="bg-[#0F141F] border border-slate-800/90 rounded-xl p-8 flex flex-col items-center justify-center text-center min-h-[380px]">
        <Activity className="w-8 h-8 text-slate-600 mb-3" aria-hidden="true" />
        <h2 className="text-base font-semibold text-slate-200">Устройство не выбрано</h2>
        <p className="text-xs text-slate-400 max-w-md mt-1">
          Выберите любое обнаруженное Bluetooth LE, NFC или Wi-Fi устройство из списка слева, чтобы изучить
          протокол, подключиться или декодировать пакеты.
        </p>
      </section>
    );
  }

  const dist = estimateDistanceMeters(device.rssi, device.ble?.txPower ?? -55);
  const rawPayloadHex =
    device.ble?.advertisingHex ?? device.nfc?.ndefRawHex ?? device.wifi?.beaconHex ?? '';
  const decoderMode: 'ble-adv' | 'nfc-ndef' | 'wifi-ie' =
    device.protocol === 'ble' ? 'ble-adv' : device.protocol === 'nfc' ? 'nfc-ndef' : 'wifi-ie';

  const handleExportMarkdown = () => {
    const md = formatDeviceReportMarkdown(device);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${device.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // RSSI Sparkline SVG points
  const history = device.rssiHistory.length ? device.rssiHistory : [device.rssi];
  const minR = -100;
  const maxR = -25;
  const sparkPoints = history
    .map((val, idx) => {
      const x = history.length === 1 ? 60 : (idx / (history.length - 1)) * 120;
      const norm = (Math.max(minR, Math.min(maxR, val)) - minR) / (maxR - minR);
      const y = 28 - norm * 24;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section
      aria-label={`Инспектор устройства ${device.name}`}
      className="bg-[#0F141F] border border-slate-800/90 rounded-xl p-4 lg:p-5 flex flex-col gap-5"
    >
      {/* Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
              device.protocol === 'ble'
                ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                : device.protocol === 'nfc'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
            }`}
          >
            {device.protocol === 'ble' && <Bluetooth className="w-5 h-5" aria-hidden="true" />}
            {device.protocol === 'nfc' && <Nfc className="w-5 h-5" aria-hidden="true" />}
            {device.protocol === 'wifi' && <Wifi className="w-5 h-5" aria-hidden="true" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-100 truncate">{device.name}</h2>
              <span className="text-xs font-mono text-slate-400">
                {device.protocol.toUpperCase()} · {device.source === 'lab' ? 'Лаб. эмулятор' : 'Аппаратный API'}
              </span>
            </div>
            <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
              <span className="font-mono text-slate-300">{device.identifier}</span>
              <span>{device.vendor}</span>
              <span className="font-mono text-slate-200">{device.rssi} dBm (~{dist} м)</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {device.protocol === 'ble' && device.ble?.connectable && (
            <button
              type="button"
              onClick={() => onConnectToggle(device.id)}
              disabled={device.connectionState === 'connecting'}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                device.connectionState === 'connected'
                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-60'
              }`}
            >
              {device.connectionState === 'connecting'
                ? 'Подключение...'
                : device.connectionState === 'connected'
                ? 'Отключить GATT'
                : 'Подключить GATT'}
            </button>
          )}

          {rawPayloadHex && (
            <button
              type="button"
              onClick={() => onOpenInDecoder(rawPayloadHex, decoderMode)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#080B12] border border-slate-700 text-slate-200 hover:border-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Binary className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              <span>В декодер</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onAnalyzeWithAgent(device)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#080B12] border border-slate-700 text-cyan-300 hover:border-cyan-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ИИ-разбор</span>
          </button>

          <button
            type="button"
            onClick={handleExportMarkdown}
            aria-label="Экспортировать отчёт устройства в Markdown"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-[#080B12] border border-slate-700 text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-[#080B12] border border-slate-800/80 rounded-lg p-3">
          <div className="text-[11px] text-slate-400">Сигнал RSSI</div>
          <div className="text-lg font-mono font-semibold text-slate-100 mt-0.5">{device.rssi} dBm</div>
        </div>
        <div className="bg-[#080B12] border border-slate-800/80 rounded-lg p-3">
          <div className="text-[11px] text-slate-400">Дистанция (оценка)</div>
          <div className="text-lg font-mono font-semibold text-slate-100 mt-0.5">~{dist} м</div>
        </div>
        <div className="bg-[#080B12] border border-slate-800/80 rounded-lg p-3">
          <div className="text-[11px] text-slate-400">Статус сессии</div>
          <div
            className={`text-sm font-medium mt-1 ${
              device.connectionState === 'connected'
                ? 'text-emerald-400'
                : device.connectionState === 'connecting'
                ? 'text-amber-400'
                : 'text-slate-300'
            }`}
          >
            {device.connectionState === 'connected'
              ? '● Активно'
              : device.connectionState === 'connecting'
              ? '▲ Рукопожатие'
              : '○ Наблюдение'}
          </div>
        </div>
        <div className="bg-[#080B12] border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between">
          <div className="text-[11px] text-slate-400">Динамика RSSI</div>
          <svg viewBox="0 0 120 32" className="w-full h-7 mt-0.5" aria-hidden="true">
            <polyline
              fill="none"
              stroke="#06B6D4"
              strokeWidth="1.75"
              points={sparkPoints}
            />
          </svg>
        </div>
      </div>

      {/* BLE GATT Inspector */}
      {device.protocol === 'ble' && device.ble && (
        <div className="flex flex-col gap-4">
          <div className="bg-[#080B12] border border-slate-800/80 rounded-lg p-3">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
              <span>Сырой Advertising пакет (AD Structures)</span>
              <span className="font-mono">
                TxPower: {device.ble.txPower} dBm · Адрес: {device.ble.addressType}
              </span>
            </div>
            <div className="font-mono text-xs text-cyan-300 break-all leading-relaxed">
              {device.ble.advertisingHex}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-100">
                Профиль GATT ({device.ble.services.length} сервисов)
              </h3>
              {device.connectionState !== 'connected' && device.ble.connectable && (
                <span className="text-xs text-slate-400">
                  Подключите GATT для чтения и записи характеристик
                </span>
              )}
            </div>

            <div className="flex flex-col gap-3">
              {device.ble.services.map((svc) => (
                <div
                  key={svc.uuid}
                  className="bg-[#080B12] border border-slate-800 rounded-lg overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-slate-900/60 border-b border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">{svc.name}</span>
                    <span className="font-mono text-[11px] text-slate-400">{svc.uuid}</span>
                  </div>

                  <div className="divide-y divide-slate-800/60">
                    {svc.characteristics.map((ch) => {
                      const isWritingThis =
                        writeTarget?.serviceUuid === svc.uuid && writeTarget?.charUuid === ch.uuid;
                      const canInteract = device.connectionState === 'connected';

                      return (
                        <div key={ch.uuid} className="p-3.5 flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-medium text-slate-100">{ch.name}</div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {ch.uuid} · [{ch.properties.join(', ')}]
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {ch.properties.includes('read') && (
                                <button
                                  type="button"
                                  disabled={!canInteract}
                                  onClick={() => onReadCharacteristic(device.id, svc.uuid, ch.uuid)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                                  <span>Read</span>
                                </button>
                              )}
                              {(ch.properties.includes('write') ||
                                ch.properties.includes('writeWithoutResponse')) && (
                                <button
                                  type="button"
                                  disabled={!canInteract}
                                  onClick={() =>
                                    setWriteTarget(
                                      isWritingThis ? null : { serviceUuid: svc.uuid, charUuid: ch.uuid }
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-slate-800 text-cyan-300 hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Send className="w-3 h-3" aria-hidden="true" />
                                  <span>Write</span>
                                </button>
                              )}
                              {ch.properties.includes('notify') && (
                                <button
                                  type="button"
                                  disabled={!canInteract}
                                  onClick={() => onToggleNotify(device.id, svc.uuid, ch.uuid)}
                                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed ${
                                    ch.notifying
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                  }`}
                                >
                                  {ch.notifying ? 'Notify ON' : 'Notify'}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#0F141F] border border-slate-800/80 rounded px-2.5 py-1.5">
                            <span className="font-mono text-slate-300">{ch.valueHex}</span>
                            <span className="text-cyan-300 font-medium">{ch.decodedValue}</span>
                          </div>

                          {isWritingThis && (
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                              <select
                                value={writeFormat}
                                onChange={(e) => setWriteFormat(e.target.value as 'utf8' | 'hex')}
                                aria-label="Формат записи в характеристику"
                                className="px-2 py-1.5 text-xs bg-[#0F141F] border border-slate-700 rounded text-slate-200"
                              >
                                <option value="utf8">UTF-8 текст</option>
                                <option value="hex">HEX байты</option>
                              </select>
                              <input
                                type="text"
                                value={writeInput}
                                onChange={(e) => setWriteInput(e.target.value)}
                                placeholder={writeFormat === 'hex' ? 'AA 01 FF' : 'STATUS'}
                                aria-label="Значение для записи в характеристику"
                                className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-[#0F141F] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-cyan-500"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  onWriteCharacteristic(device.id, svc.uuid, ch.uuid, writeInput, writeFormat);
                                  setWriteTarget(null);
                                }}
                                className="px-3 py-1.5 text-xs font-semibold rounded bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
                              >
                                Отправить
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* NFC Inspector & NDEF Writer */}
      {device.protocol === 'nfc' && device.nfc && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3">
              <div className="text-slate-400">Технология</div>
              <div className="text-slate-100 font-medium mt-0.5">{device.nfc.technology}</div>
            </div>
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3">
              <div className="text-slate-400">ATQA / SAK</div>
              <div className="font-mono text-amber-300 mt-0.5">
                {device.nfc.atqa} / {device.nfc.sak}
              </div>
            </div>
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3 flex items-center justify-between">
              <div>
                <div className="text-slate-400">Память и доступ</div>
                <div className="font-mono text-slate-100 mt-0.5">
                  {device.nfc.usedBytes} / {device.nfc.memorySizeBytes} байт
                </div>
              </div>
              {device.nfc.locked ? (
                <Lock className="w-4 h-4 text-rose-400" aria-label="Только чтение" />
              ) : (
                <Unlock className="w-4 h-4 text-emerald-400" aria-label="Перезаписываемая" />
              )}
            </div>
          </div>

          <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3.5">
            <h3 className="text-xs font-semibold text-slate-200 mb-2">
              NDEF-записи ({device.nfc.records.length})
            </h3>
            <div className="flex flex-col gap-2">
              {device.nfc.records.map((rec, idx) => (
                <div
                  key={idx}
                  className="bg-[#0F141F] border border-slate-800/80 rounded p-2.5 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {rec.tnfLabel} · Тип <span className="font-mono text-amber-300">{rec.recordType}</span>
                    </span>
                    {rec.lang && <span className="font-mono">lang: {rec.lang}</span>}
                  </div>
                  <div className="text-sm text-slate-100 font-medium break-all">{rec.decodedText}</div>
                  <div className="font-mono text-[11px] text-slate-500 break-all">{rec.payloadHex}</div>
                </div>
              ))}
            </div>
          </div>

          {device.nfc.memoryPagesHex.length > 0 && (
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3.5">
              <h3 className="text-xs font-semibold text-slate-200 mb-2">Страницы памяти (Page 00–07)</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                {device.nfc.memoryPagesHex.map((pageHex, i) => (
                  <div key={i} className="bg-[#0F141F] border border-slate-800/70 rounded px-2.5 py-1.5 flex justify-between">
                    <span className="text-slate-500">P{i.toString().padStart(2, '0')}</span>
                    <span className="text-slate-200">{pageHex}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {device.nfc.writable && !device.nfc.locked && (
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3.5 flex flex-col gap-2.5">
              <h3 className="text-xs font-semibold text-slate-200">Запись новой NDEF-записи на метку</h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={ndefType}
                  onChange={(e) => setNdefType(e.target.value as 'url' | 'text')}
                  aria-label="Тип NDEF записи"
                  className="px-2.5 py-1.5 text-xs bg-[#0F141F] border border-slate-700 rounded-lg text-slate-200"
                >
                  <option value="url">URI / Ссылка (U)</option>
                  <option value="text">Текст UTF-8 (T)</option>
                </select>
                <input
                  type="text"
                  value={ndefValue}
                  onChange={(e) => setNdefValue(e.target.value)}
                  aria-label="Содержимое NDEF записи"
                  className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#0F141F] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => onWriteNfcRecord(device.id, ndefType, ndefValue)}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer whitespace-nowrap"
                >
                  Записать NDEF
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Wi-Fi 802.11 Inspector */}
      {device.protocol === 'wifi' && device.wifi && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3">
              <div className="text-slate-400">Канал и ширина</div>
              <div className="font-mono text-slate-100 mt-0.5">
                Ch {device.wifi.channel} · {device.wifi.frequencyMhz} МГц ({device.wifi.bandwidthMhz} МГц)
              </div>
            </div>
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3">
              <div className="text-slate-400">Шифрование</div>
              <div className="font-mono text-emerald-300 mt-0.5">
                {device.wifi.security} · {device.wifi.cipher}
              </div>
            </div>
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3 flex items-center justify-between">
              <div>
                <div className="text-slate-400">Аудит PMF / WPS</div>
                <div className="text-slate-100 mt-0.5">
                  PMF: {device.wifi.pmfRequired ? 'Да' : 'Нет'} · WPS: {device.wifi.wpsEnabled ? 'Вкл' : 'Выкл'}
                </div>
              </div>
              {device.wifi.security === 'OPEN' || device.wifi.wpsEnabled ? (
                <ShieldAlert className="w-4 h-4 text-amber-400" aria-label="Предупреждение безопасности" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-400" aria-label="Защищено" />
              )}
            </div>
          </div>

          <div className="bg-[#080B12] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-900/60 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200">
                Information Elements (IE фрейма Beacon)
              </h3>
              <span className="font-mono text-[11px] text-slate-400">
                Beacon: {device.wifi.beaconIntervalMs} ms · Клиенты: ~{device.wifi.clientsEstimate}
              </span>
            </div>
            <div className="divide-y divide-slate-800/60">
              {device.wifi.informationElements.map((ie, idx) => (
                <div key={idx} className="px-3.5 py-2.5 flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">
                      <span className="font-mono text-emerald-400 mr-2">
                        0x{ie.tagId.toString(16).toUpperCase().padStart(2, '0')}
                      </span>
                      {ie.tagName}
                    </span>
                    <span className="text-slate-300">{ie.decoded}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 break-all">{ie.rawHex}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
