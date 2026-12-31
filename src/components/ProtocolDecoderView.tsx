import { useState } from 'react';
import { Binary, Bot, Copy, Play } from 'lucide-react';
import {
  autoDecodeHex,
  encodeNdefTextRecord,
  encodeNdefUriRecord,
  formatHexBytes,
} from '../utils/decoders';
import type { ProtocolDecodeResult } from '../types/wireless';

interface ProtocolDecoderViewProps {
  initialHex: string;
  initialMode: 'auto' | 'ble-adv' | 'nfc-ndef' | 'wifi-ie' | 'raw-bytes';
  onSendToAgent: (hex: string, result: ProtocolDecodeResult) => void;
}

const PRESETS: Array<{
  label: string;
  mode: 'ble-adv' | 'nfc-ndef' | 'wifi-ie' | 'raw-bytes';
  hex: string;
}> = [
  {
    label: 'Apple iBeacon (BLE)',
    mode: 'ble-adv',
    hex: '02 01 06 1A FF 4C 00 02 15 E2 C5 6D B5 DF FB 48 D2 B0 60 D0 F5 A7 10 96 E0 00 0A 00 14 C5',
  },
  {
    label: 'BLE Eddystone-URL',
    mode: 'ble-adv',
    hex: '02 01 06 03 03 AA FE 0E 16 AA FE 10 EE 03 72 61 64 69 6F 2E 6C 61 62',
  },
  {
    label: 'NFC NDEF URI (TLV)',
    mode: 'nfc-ndef',
    hex: '03 1C D1 01 18 55 04 72 61 64 69 6F 2E 6C 61 62 2F 61 63 63 65 73 73 2F 34 32 30 31 FE',
  },
  {
    label: 'Wi-Fi 802.11 WPA3 RSN',
    mode: 'wifi-ie',
    hex: '00 06 4C 61 62 41 50 35 03 01 24 30 14 01 00 00 0F AC 04 01 00 00 0F AC 04 01 00 00 0F AC 08 C0 00',
  },
];

export function ProtocolDecoderView({
  initialHex,
  initialMode,
  onSendToAgent,
}: ProtocolDecoderViewProps) {
  const [hexInput, setHexInput] = useState(initialHex);
  const [mode, setMode] = useState<'auto' | 'ble-adv' | 'nfc-ndef' | 'wifi-ie' | 'raw-bytes'>(initialMode);
  const [result, setResult] = useState<ProtocolDecodeResult>(() => autoDecodeHex(initialHex, initialMode));

  const [genType, setGenType] = useState<'uri' | 'text'>('uri');
  const [genText, setGenText] = useState('https://radio.lab/gate-7');
  const [copied, setCopied] = useState(false);

  const handleDecode = (nextHex = hexInput, nextMode = mode) => {
    setResult(autoDecodeHex(nextHex, nextMode));
  };

  const handleGenerateNdef = () => {
    const bytes =
      genType === 'uri' ? encodeNdefUriRecord(genText, true) : encodeNdefTextRecord(genText, 'ru', true);
    const hex = formatHexBytes(bytes);
    setHexInput(hex);
    setMode('nfc-ndef');
    setResult(autoDecodeHex(hex, 'nfc-ndef'));
  };

  const handleCopyHex = () => {
    navigator.clipboard?.writeText(hexInput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left column: Input, Presets, NDEF Encoder */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        <section className="bg-[#0F141F] border border-slate-800/90 rounded-xl p-4 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Binary className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-100">Входной HEX-буфер</h2>
            </div>
            <select
              value={mode}
              onChange={(e) => {
                const nextMode = e.target.value as typeof mode;
                setMode(nextMode);
                handleDecode(hexInput, nextMode);
              }}
              aria-label="Режим декодирования"
              className="px-2.5 py-1 text-xs bg-[#080B12] border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="auto">Автоопределение</option>
              <option value="ble-adv">BLE Advertising</option>
              <option value="nfc-ndef">NFC NDEF</option>
              <option value="wifi-ie">Wi-Fi 802.11 IE</option>
              <option value="raw-bytes">Raw Binary / Endian</option>
            </select>
          </div>

          <textarea
            rows={5}
            value={hexInput}
            onChange={(e) => setHexInput(e.target.value)}
            placeholder="Вставьте hex-последовательность, например: 02 01 06 1A FF 4C 00..."
            aria-label="Поле ввода HEX данных для декодирования"
            className="w-full p-3 text-xs font-mono bg-[#080B12] border border-slate-800 rounded-lg text-cyan-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDecode()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Декодировать</span>
              </button>
              <button
                type="button"
                onClick={handleCopyHex}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#080B12] border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copied ? 'Скопировано' : 'Копировать'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSendToAgent(hexInput, result)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#080B12] border border-slate-700 text-cyan-300 hover:border-cyan-500/60 cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Разбор ИИ-агентом</span>
            </button>
          </div>

          <div className="pt-2 border-t border-slate-800/80">
            <div className="text-[11px] text-slate-400 mb-2">Готовые образцы фреймов:</div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setHexInput(p.hex);
                    setMode(p.mode);
                    handleDecode(p.hex, p.mode);
                  }}
                  className="px-2.5 py-1 rounded-md text-xs bg-[#080B12] border border-slate-800 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200 transition-colors cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* NDEF Encoder Helper */}
        <section className="bg-[#0F141F] border border-slate-800/90 rounded-xl p-4 flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-slate-100">Генератор NFC NDEF-кадров (TLV)</h3>
          <p className="text-xs text-slate-400">
            Кодирует URL или UTF-8 текст в стандартный бинарный буфер NFC Forum Type 2 (0x03 ... 0xFE).
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={genType}
              onChange={(e) => setGenType(e.target.value as 'uri' | 'text')}
              aria-label="Тип генерируемого NDEF кадра"
              className="px-2.5 py-1.5 text-xs bg-[#080B12] border border-slate-700 rounded-lg text-slate-200"
            >
              <option value="uri">URI (U)</option>
              <option value="text">Текст (T)</option>
            </select>
            <input
              type="text"
              value={genText}
              onChange={(e) => setGenText(e.target.value)}
              aria-label="Данные для кодирования в NDEF"
              className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#080B12] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-amber-400"
            />
            <button
              type="button"
              onClick={handleGenerateNdef}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer whitespace-nowrap"
            >
              Собрать HEX
            </button>
          </div>
        </section>
      </div>

      {/* Right column: Decoded Output & Hex Dump Table */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <section className="bg-[#0F141F] border border-slate-800/90 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">{result.protocolLabel}</h2>
              <p className="text-xs text-slate-400 mt-0.5">{result.summary}</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono text-slate-400">
              <span>{result.byteLength} байт</span>
              <span>CRC16: {result.crc16Ccitt}</span>
            </div>
          </div>

          {result.warnings.length > 0 && (
            <div className="bg-rose-950/40 border border-rose-800/60 rounded-lg p-3 text-xs text-rose-200 flex flex-col gap-1">
              {result.warnings.map((w, i) => (
                <div key={i}>▲ {w}</div>
              ))}
            </div>
          )}

          {/* Decoded Fields Table */}
          <div className="bg-[#080B12] border border-slate-800 rounded-lg overflow-hidden">
            <div className="grid grid-cols-12 px-3.5 py-2 bg-slate-900/60 border-b border-slate-800 text-[11px] font-medium text-slate-400">
              <div className="col-span-2">Смещ.</div>
              <div className="col-span-4">Поле</div>
              <div className="col-span-6">Декодированное значение</div>
            </div>
            <div className="divide-y divide-slate-800/60">
              {result.fields.length === 0 ? (
                <div className="px-3.5 py-6 text-center text-xs text-slate-500">
                  Нет распознанных структур
                </div>
              ) : (
                result.fields.map((field, idx) => (
                  <div key={idx} className="grid grid-cols-12 px-3.5 py-2.5 text-xs gap-2 items-start">
                    <div className="col-span-2 font-mono text-slate-500">{field.offset ?? '—'}</div>
                    <div className="col-span-4 font-medium text-slate-300">{field.label}</div>
                    <div className="col-span-6 flex flex-col gap-1 min-w-0">
                      <span className="text-cyan-200 break-words">{field.value}</span>
                      {field.rawHex && (
                        <span className="font-mono text-[11px] text-slate-500 break-all">
                          {field.rawHex}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Byte Matrix + ASCII */}
          {result.bytes.length > 0 && (
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Построчный дамп (Hex + ASCII)</span>
                <span className="font-mono">ASCII: {result.asciiPreview}</span>
              </div>
              <div className="font-mono text-xs text-slate-300 flex flex-col gap-1 overflow-x-auto">
                {Array.from({ length: Math.ceil(result.bytes.length / 16) }).map((_, rowIdx) => {
                  const slice = result.bytes.slice(rowIdx * 16, rowIdx * 16 + 16);
                  const offset = (rowIdx * 16).toString(16).toUpperCase().padStart(4, '0');
                  const hexCols = slice
                    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
                    .join(' ')
                    .padEnd(47, ' ');
                  const ascii = slice
                    .map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.'))
                    .join('');
                  return (
                    <div key={rowIdx} className="whitespace-pre flex gap-4">
                      <span className="text-slate-500">{offset}:</span>
                      <span className="text-slate-200">{hexCols}</span>
                      <span className="text-cyan-400/80">|{ascii}|</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
