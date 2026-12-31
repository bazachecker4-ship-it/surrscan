import { useEffect, useMemo, useRef, useState } from 'react';
import { AiAgentPanel } from './components/AiAgentPanel';
import { DeviceInspector } from './components/DeviceInspector';
import { DeviceListPanel } from './components/DeviceListPanel';
import { EventLogDrawer } from './components/EventLogDrawer';
import { ProtocolDecoderView } from './components/ProtocolDecoderView';
import { RfRadarCanvas } from './components/RfRadarCanvas';
import { TopBar } from './components/TopBar';
import { INITIAL_LAB_DEVICES, INITIAL_PACKET_LOGS } from './data/mockLabDevices';
import type {
  PacketLogEntry,
  ProtocolDecodeResult,
  RadioProtocol,
  SortField,
  WirelessDevice,
  WorkspaceTab,
} from './types/wireless';
import {
  bytesToUtf8,
  decodeNdefMessage,
  encodeNdefTextRecord,
  encodeNdefUriRecord,
  formatHexBytes,
  parseHexString,
} from './utils/decoders';
import { filterAndSortDevices } from './utils/rfLogic';
import {
  detectHardwareCapabilities,
  requestRealBluetoothDevice,
  startWebNfcScan,
  writeWebNfcRecord,
} from './utils/webHardware';

export default function App() {
  const [devices, setDevices] = useState<WirelessDevice[]>(INITIAL_LAB_DEVICES);
  const [selectedId, setSelectedId] = useState<string | null>(INITIAL_LAB_DEVICES[0]?.id ?? null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('scanner');

  const [isScanning, setIsScanning] = useState<boolean>(true);
  const [sweepAngle, setSweepAngle] = useState<number>(35);

  const [protocolFilter, setProtocolFilter] = useState<RadioProtocol | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortField>('rssi');

  const [logs, setLogs] = useState<PacketLogEntry[]>(INITIAL_PACKET_LOGS);
  const [hardwareNotice, setHardwareNotice] = useState<string | null>(null);
  const [nfcListening, setNfcListening] = useState<boolean>(false);
  const nfcStopRef = useRef<(() => void) | null>(null);

  const [decoderHex, setDecoderHex] = useState<string>(
    INITIAL_LAB_DEVICES[0]?.ble?.advertisingHex ?? ''
  );
  const [decoderMode, setDecoderMode] = useState<
    'auto' | 'ble-adv' | 'nfc-ndef' | 'wifi-ie' | 'raw-bytes'
  >('ble-adv');
  const [agentDecodeContext, setAgentDecodeContext] = useState<ProtocolDecodeResult | null>(null);

  const capabilities = useMemo(() => detectHardwareCapabilities(), []);

  const appendLog = (entry: Omit<PacketLogEntry, 'id' | 'timestamp'>) => {
    setLogs((prev) => [
      {
        ...entry,
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
      },
      ...prev.slice(0, 79),
    ]);
  };

  // Radar sweep & RSSI live telemetry simulation when scanning is active
  useEffect(() => {
    if (!isScanning) return;

    const sweepTimer = window.setInterval(() => {
      setSweepAngle((prev) => (prev + 12) % 360);
    }, 180);

    const rssiTimer = window.setInterval(() => {
      const now = Date.now();
      setDevices((prev) =>
        prev.map((dev) => {
          const delta = Math.round((Math.random() - 0.5) * 4);
          const minBound = dev.protocol === 'nfc' ? -46 : -92;
          const maxBound = dev.protocol === 'nfc' ? -28 : -36;
          const nextRssi = Math.max(minBound, Math.min(maxBound, dev.rssi + delta));

          // Update any active BLE notifications
          let nextBle = dev.ble;
          if (dev.ble && dev.connectionState === 'connected') {
            let updatedAny = false;
            const nextServices = dev.ble.services.map((svc) => ({
              ...svc,
              characteristics: svc.characteristics.map((ch) => {
                if (!ch.notifying) return ch;
                updatedAny = true;
                if (ch.uuid === '0x2A6E') {
                  const tempC = 23.5 + Math.random() * 2.5;
                  const rawVal = Math.round(tempC * 100);
                  const hex = formatHexBytes([rawVal & 0xff, (rawVal >> 8) & 0xff]);
                  return {
                    ...ch,
                    valueHex: hex,
                    decodedValue: `${tempC.toFixed(2)} °C (Notify)`,
                    lastUpdated: now,
                  };
                }
                if (ch.uuid === '0x2A6F') {
                  const hum = 45 + Math.random() * 5;
                  const rawVal = Math.round(hum * 100);
                  const hex = formatHexBytes([rawVal & 0xff, (rawVal >> 8) & 0xff]);
                  return {
                    ...ch,
                    valueHex: hex,
                    decodedValue: `${hum.toFixed(2)} % (Notify)`,
                    lastUpdated: now,
                  };
                }
                return ch;
              }),
            }));
            if (updatedAny) {
              nextBle = { ...dev.ble, services: nextServices };
            }
          }

          return {
            ...dev,
            rssi: nextRssi,
            rssiHistory: [...dev.rssiHistory.slice(-11), nextRssi],
            lastSeen: now,
            ble: nextBle,
          };
        })
      );
    }, 2000);

    return () => {
      window.clearInterval(sweepTimer);
      window.clearInterval(rssiTimer);
    };
  }, [isScanning]);

  useEffect(() => {
    return () => {
      nfcStopRef.current?.();
    };
  }, []);

  const filteredDevices = useMemo(
    () =>
      filterAndSortDevices(devices, {
        protocol: protocolFilter,
        query: searchQuery,
        sortBy,
      }),
    [devices, protocolFilter, searchQuery, sortBy]
  );

  const selectedDevice = useMemo(
    () => devices.find((d) => d.id === selectedId) ?? filteredDevices[0] ?? null,
    [devices, selectedId, filteredDevices]
  );

  const handleToggleFavorite = (id: string) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, favorite: !d.favorite } : d))
    );
  };

  const handleConnectToggle = (deviceId: string) => {
    const target = devices.find((d) => d.id === deviceId);
    if (!target) return;

    if (target.connectionState === 'connected') {
      // Disconnect real GATT device if present
      const native = target.ble?.nativeDevice as { gatt?: { disconnect?: () => void } } | undefined;
      native?.gatt?.disconnect?.();

      setDevices((prev) =>
        prev.map((d) => (d.id === deviceId ? { ...d, connectionState: 'idle' } : d))
      );
      appendLog({
        protocol: target.protocol,
        deviceId,
        deviceName: target.name,
        direction: 'info',
        summary: 'Соединение GATT закрыто пользователем.',
      });
      return;
    }

    setDevices((prev) =>
      prev.map((d) => (d.id === deviceId ? { ...d, connectionState: 'connecting' } : d))
    );
    appendLog({
      protocol: target.protocol,
      deviceId,
      deviceName: target.name,
      direction: 'tx',
      summary: 'CONNECT_REQ · Установка GATT-сессии и обнаружение сервисов...',
    });

    window.setTimeout(() => {
      setDevices((prev) =>
        prev.map((d) => (d.id === deviceId ? { ...d, connectionState: 'connected' } : d))
      );
      appendLog({
        protocol: target.protocol,
        deviceId,
        deviceName: target.name,
        direction: 'rx',
        summary: `GATT Connected · Обнаружено сервисов: ${target.ble?.services.length ?? 0}`,
      });
    }, 350);
  };

  const handleReadCharacteristic = (deviceId: string, serviceUuid: string, charUuid: string) => {
    const target = devices.find((d) => d.id === deviceId);
    if (!target?.ble) return;

    const svc = target.ble.services.find((s) => s.uuid === serviceUuid);
    const ch = svc?.characteristics.find((c) => c.uuid === charUuid);
    if (!ch) return;

    // Refresh lab telemetry values on read
    let nextHex = ch.valueHex;
    let nextDecoded = ch.decodedValue;
    if (charUuid === '0x2A6E') {
      const tempC = 23.8 + Math.random() * 2.1;
      const raw = Math.round(tempC * 100);
      nextHex = formatHexBytes([raw & 0xff, (raw >> 8) & 0xff]);
      nextDecoded = `${tempC.toFixed(2)} °C (sint16 LE / 100)`;
    } else if (charUuid === '0x2A19') {
      const pct = Math.max(20, Math.min(100, parseInt(ch.decodedValue, 10) || 88));
      nextHex = formatHexBytes([pct]);
      nextDecoded = `${pct}%`;
    }

    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId || !d.ble) return d;
        return {
          ...d,
          ble: {
            ...d.ble,
            services: d.ble.services.map((s) =>
              s.uuid !== serviceUuid
                ? s
                : {
                    ...s,
                    characteristics: s.characteristics.map((c) =>
                      c.uuid !== charUuid
                        ? c
                        : { ...c, valueHex: nextHex, decodedValue: nextDecoded, lastUpdated: Date.now() }
                    ),
                  }
            ),
          },
        };
      })
    );

    appendLog({
      protocol: 'ble',
      deviceId,
      deviceName: target.name,
      direction: 'rx',
      summary: `GATT Read ${ch.name} (${charUuid}) -> ${nextDecoded}`,
      hex: nextHex,
    });
  };

  const handleWriteCharacteristic = (
    deviceId: string,
    serviceUuid: string,
    charUuid: string,
    input: string,
    format: 'utf8' | 'hex'
  ) => {
    const target = devices.find((d) => d.id === deviceId);
    if (!target?.ble) return;

    let bytes: number[] = [];
    if (format === 'hex') {
      const parsed = parseHexString(input);
      if (parsed.error) {
        appendLog({
          protocol: 'ble',
          deviceId,
          deviceName: target.name,
          direction: 'err',
          summary: `Ошибка HEX-записи: ${parsed.error}`,
        });
        return;
      }
      bytes = parsed.bytes;
    } else {
      bytes = Array.from(new TextEncoder().encode(input));
    }

    const hexStr = formatHexBytes(bytes);
    const textStr = bytesToUtf8(bytes);

    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId || !d.ble) return d;
        return {
          ...d,
          ble: {
            ...d.ble,
            services: d.ble.services.map((s) =>
              s.uuid !== serviceUuid
                ? s
                : {
                    ...s,
                    characteristics: s.characteristics.map((c) =>
                      c.uuid !== charUuid
                        ? c
                        : { ...c, valueHex: hexStr, decodedValue: textStr, lastUpdated: Date.now() }
                    ),
                  }
            ),
          },
        };
      })
    );

    appendLog({
      protocol: 'ble',
      deviceId,
      deviceName: target.name,
      direction: 'tx',
      summary: `GATT Write ${charUuid} <- "${textStr}"`,
      hex: hexStr,
    });
  };

  const handleToggleNotify = (deviceId: string, serviceUuid: string, charUuid: string) => {
    const target = devices.find((d) => d.id === deviceId);
    if (!target?.ble) return;

    let nextState = false;
    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId || !d.ble) return d;
        return {
          ...d,
          ble: {
            ...d.ble,
            services: d.ble.services.map((s) =>
              s.uuid !== serviceUuid
                ? s
                : {
                    ...s,
                    characteristics: s.characteristics.map((c) => {
                      if (c.uuid !== charUuid) return c;
                      nextState = !c.notifying;
                      return { ...c, notifying: nextState };
                    }),
                  }
            ),
          },
        };
      })
    );

    appendLog({
      protocol: 'ble',
      deviceId,
      deviceName: target.name,
      direction: 'info',
      summary: `CCCD Notify ${charUuid}: ${nextState ? 'Включено' : 'Отключено'}`,
    });
  };

  const handleWriteNfcRecord = async (deviceId: string, type: 'url' | 'text', value: string) => {
    const target = devices.find((d) => d.id === deviceId);
    if (!target?.nfc || !value.trim()) return;

    if (target.source === 'web-nfc') {
      try {
        await writeWebNfcRecord(type, value.trim());
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Ошибка Web NFC записи.';
        setHardwareNotice(msg);
      }
    }

    const encodedBytes =
      type === 'url'
        ? encodeNdefUriRecord(value.trim(), true)
        : encodeNdefTextRecord(value.trim(), 'ru', true);
    const hexStr = formatHexBytes(encodedBytes);
    const parsed = decodeNdefMessage(encodedBytes);

    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId || !d.nfc) return d;
        return {
          ...d,
          nfc: {
            ...d.nfc,
            ndefRawHex: hexStr,
            usedBytes: encodedBytes.length,
            records: parsed.records,
          },
        };
      })
    );

    appendLog({
      protocol: 'nfc',
      deviceId,
      deviceName: target.name,
      direction: 'tx',
      summary: `NDEF Write (${type.toUpperCase()}): ${value.trim()}`,
      hex: hexStr,
    });
  };

  const handlePairBluetooth = async () => {
    setHardwareNotice(null);
    if (!capabilities.webBluetooth) {
      setHardwareNotice(
        'Web Bluetooth API недоступен в текущем браузере/среде. Используйте Chrome/Edge по HTTPS или исследуйте лабораторные BLE-устройства в списке.'
      );
      return;
    }

    try {
      const realDevice = await requestRealBluetoothDevice();
      setDevices((prev) => [realDevice, ...prev.filter((d) => d.id !== realDevice.id)]);
      setSelectedId(realDevice.id);
      appendLog({
        protocol: 'ble',
        deviceId: realDevice.id,
        deviceName: realDevice.name,
        direction: 'rx',
        summary: `Web Bluetooth сопряжение завершено (${realDevice.ble?.services.length ?? 0} сервисов GATT).`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Подключение Web Bluetooth отменено.';
      setHardwareNotice(msg);
      appendLog({
        protocol: 'system',
        deviceName: 'Web Bluetooth',
        direction: 'err',
        summary: msg,
      });
    }
  };

  const handleScanWebNfc = async () => {
    setHardwareNotice(null);
    if (nfcListening) {
      nfcStopRef.current?.();
      nfcStopRef.current = null;
      setNfcListening(false);
      return;
    }

    if (!capabilities.webNfc) {
      setHardwareNotice(
        'Web NFC API доступен только в Chrome на Android по HTTPS. Для настольных ПК используйте лабораторные NFC-теги и NDEF-декодер.'
      );
      return;
    }

    try {
      const stop = await startWebNfcScan(
        (tagDevice) => {
          setDevices((prev) => [tagDevice, ...prev.filter((d) => d.id !== tagDevice.id)]);
          setSelectedId(tagDevice.id);
          appendLog({
            protocol: 'nfc',
            deviceId: tagDevice.id,
            deviceName: tagDevice.name,
            direction: 'rx',
            summary: `Физическая NFC-метка считана (UID: ${tagDevice.identifier})`,
            hex: tagDevice.nfc?.ndefRawHex,
          });
        },
        (errMsg) => setHardwareNotice(errMsg)
      );
      nfcStopRef.current = stop;
      setNfcListening(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Не удалось запустить Web NFC.';
      setHardwareNotice(msg);
    }
  };

  const openInDecoder = (
    hex: string,
    mode: 'auto' | 'ble-adv' | 'nfc-ndef' | 'wifi-ie' | 'raw-bytes'
  ) => {
    setDecoderHex(hex);
    setDecoderMode(mode);
    setActiveTab('decoder');
  };

  return (
    <div className="min-h-screen bg-[#080B12] text-slate-100 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isScanning={isScanning}
        onToggleScan={() => setIsScanning((s) => !s)}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto p-4 lg:p-6 flex flex-col gap-5">
        {/* Hardware Capability Context Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 px-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Web Bluetooth:{' '}
              <strong className={capabilities.webBluetooth ? 'text-emerald-400' : 'text-slate-300'}>
                {capabilities.webBluetooth ? 'Доступен' : 'Только эмулятор'}
              </strong>
            </span>
            <span>
              Web NFC:{' '}
              <strong className={capabilities.webNfc ? 'text-emerald-400' : 'text-slate-300'}>
                {capabilities.webNfc ? 'Доступен' : 'Только эмулятор'}
              </strong>
            </span>
            <span>
              Сеть браузера: <strong className="text-slate-200 font-mono">{capabilities.connectionSummary}</strong>
            </span>
          </div>
          <div className="font-mono text-slate-400">
            Устройств в эфире: <strong className="text-slate-200">{devices.length}</strong>
          </div>
        </div>

        {activeTab === 'scanner' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 flex flex-col gap-5">
              <RfRadarCanvas
                devices={filteredDevices}
                selectedId={selectedDevice?.id ?? null}
                onSelectDevice={(id) => setSelectedId(id)}
                isScanning={isScanning}
                sweepAngle={sweepAngle}
              />
              <DeviceListPanel
                devices={filteredDevices}
                totalCount={devices.length}
                selectedId={selectedDevice?.id ?? null}
                onSelectDevice={(id) => setSelectedId(id)}
                onToggleFavorite={handleToggleFavorite}
                protocolFilter={protocolFilter}
                onChangeProtocol={setProtocolFilter}
                searchQuery={searchQuery}
                onChangeSearch={setSearchQuery}
                sortBy={sortBy}
                onChangeSort={setSortBy}
                onPairBluetooth={handlePairBluetooth}
                onScanWebNfc={handleScanWebNfc}
                webBluetoothSupported={capabilities.webBluetooth}
                webNfcSupported={capabilities.webNfc}
                nfcListening={nfcListening}
                hardwareNotice={hardwareNotice}
              />
            </div>

            <div className="lg:col-span-7">
              <DeviceInspector
                device={selectedDevice}
                onConnectToggle={handleConnectToggle}
                onReadCharacteristic={handleReadCharacteristic}
                onWriteCharacteristic={handleWriteCharacteristic}
                onToggleNotify={handleToggleNotify}
                onWriteNfcRecord={handleWriteNfcRecord}
                onOpenInDecoder={openInDecoder}
                onAnalyzeWithAgent={(dev) => {
                  setSelectedId(dev.id);
                  setAgentDecodeContext(null);
                  setActiveTab('agent');
                }}
              />
            </div>
          </div>
        )}

        {activeTab === 'inspector' && (
          <DeviceInspector
            device={selectedDevice}
            onConnectToggle={handleConnectToggle}
            onReadCharacteristic={handleReadCharacteristic}
            onWriteCharacteristic={handleWriteCharacteristic}
            onToggleNotify={handleToggleNotify}
            onWriteNfcRecord={handleWriteNfcRecord}
            onOpenInDecoder={openInDecoder}
            onAnalyzeWithAgent={(dev) => {
              setSelectedId(dev.id);
              setAgentDecodeContext(null);
              setActiveTab('agent');
            }}
          />
        )}

        {activeTab === 'decoder' && (
          <ProtocolDecoderView
            key={`${decoderMode}-${decoderHex.slice(0, 16)}`}
            initialHex={decoderHex}
            initialMode={decoderMode}
            onSendToAgent={(hex, result) => {
              setDecoderHex(hex);
              setAgentDecodeContext(result);
              setActiveTab('agent');
            }}
          />
        )}

        {activeTab === 'agent' && (
          <AiAgentPanel
            selectedDevice={selectedDevice}
            pendingHex={decoderHex || null}
            pendingDecodeResult={agentDecodeContext}
          />
        )}

        <EventLogDrawer
          logs={logs}
          onClear={() => setLogs([])}
          onInspectHex={(hex, proto) => {
            const mode =
              proto === 'ble'
                ? 'ble-adv'
                : proto === 'nfc'
                ? 'nfc-ndef'
                : proto === 'wifi'
                ? 'wifi-ie'
                : 'auto';
            openInDecoder(hex, mode);
          }}
        />
      </main>
    </div>
  );
}
