import type { GattCharacteristic, GattService, NdefRecordItem, WirelessDevice } from '../types/wireless';
import { bytesToUtf8, formatHexBytes } from './decoders';

export interface HardwareCapabilities {
  webBluetooth: boolean;
  webNfc: boolean;
  networkInfo: boolean;
  connectionSummary: string;
}

export function detectHardwareCapabilities(): HardwareCapabilities {
  const nav = typeof navigator !== 'undefined' ? (navigator as unknown as Record<string, unknown>) : {};
  const webBluetooth = typeof nav.bluetooth === 'object' && nav.bluetooth !== null;
  const webNfc = typeof window !== 'undefined' && 'NDEFReader' in window;
  const conn = nav.connection as { effectiveType?: string; downlink?: number; rtt?: number; type?: string } | undefined;

  let connectionSummary = 'Недоступно';
  if (conn) {
    const parts: string[] = [];
    if (conn.type) parts.push(conn.type.toUpperCase());
    if (conn.effectiveType) parts.push(conn.effectiveType.toUpperCase());
    if (typeof conn.downlink === 'number') parts.push(`${conn.downlink} Мбит/с`);
    if (typeof conn.rtt === 'number') parts.push(`RTT ${conn.rtt} мс`);
    connectionSummary = parts.join(' · ') || 'Активно';
  }

  return {
    webBluetooth,
    webNfc,
    networkInfo: Boolean(conn),
    connectionSummary,
  };
}

interface NativeBluetoothCharacteristic {
  uuid: string;
  properties: {
    read: boolean;
    write: boolean;
    writeWithoutResponse: boolean;
    notify: boolean;
    indicate: boolean;
  };
  readValue: () => Promise<DataView>;
  writeValue?: (val: BufferSource) => Promise<void>;
  writeValueWithResponse?: (val: BufferSource) => Promise<void>;
}

interface NativeBluetoothService {
  uuid: string;
  isPrimary: boolean;
  getCharacteristics: () => Promise<NativeBluetoothCharacteristic[]>;
}

interface NativeBluetoothDevice {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<NativeBluetoothService[]>;
    }>;
    disconnect: () => void;
  };
}

const KNOWN_GATT_NAMES: Record<string, string> = {
  '00001800-0000-1000-8000-00805f9b34fb': 'Generic Access',
  '00001801-0000-1000-8000-00805f9b34fb': 'Generic Attribute',
  '0000180a-0000-1000-8000-00805f9b34fb': 'Device Information',
  '0000180d-0000-1000-8000-00805f9b34fb': 'Heart Rate',
  '0000180f-0000-1000-8000-00805f9b34fb': 'Battery Service',
  '0000181a-0000-1000-8000-00805f9b34fb': 'Environmental Sensing',
  '00002a00-0000-1000-8000-00805f9b34fb': 'Device Name',
  '00002a19-0000-1000-8000-00805f9b34fb': 'Battery Level',
  '00002a29-0000-1000-8000-00805f9b34fb': 'Manufacturer Name',
};

function labelForUuid(uuid: string): string {
  const lower = uuid.toLowerCase();
  if (KNOWN_GATT_NAMES[lower]) return KNOWN_GATT_NAMES[lower];
  if (lower.endsWith('-0000-1000-8000-00805f9b34fb')) {
    return `UUID 0x${lower.slice(4, 8).toUpperCase()}`;
  }
  return `Custom (${uuid.slice(0, 8)}…)`;
}

export async function requestRealBluetoothDevice(): Promise<WirelessDevice> {
  const bt = (navigator as unknown as {
    bluetooth?: {
      requestDevice: (opts: {
        acceptAllDevices: boolean;
        optionalServices: string[];
      }) => Promise<NativeBluetoothDevice>;
    };
  }).bluetooth;

  if (!bt) {
    throw new Error('Web Bluetooth API не поддерживается в этом браузере или контексте.');
  }

  const device = await bt.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      'generic_access',
      'device_information',
      'battery_service',
      'heart_rate',
      'environmental_sensing',
    ],
  });

  const services: GattService[] = [];
  let connected = false;

  if (device.gatt) {
    const server = await device.gatt.connect();
    connected = true;
    const primaryServices = await server.getPrimaryServices();

    for (const svc of primaryServices) {
      const chars = await svc.getCharacteristics();
      const mappedChars: GattCharacteristic[] = [];

      for (const ch of chars) {
        const props: GattCharacteristic['properties'] = [];
        if (ch.properties.read) props.push('read');
        if (ch.properties.write) props.push('write');
        if (ch.properties.writeWithoutResponse) props.push('writeWithoutResponse');
        if (ch.properties.notify) props.push('notify');
        if (ch.properties.indicate) props.push('indicate');

        let valueHex = '—';
        let decodedValue = 'Не прочитано';

        if (ch.properties.read) {
          try {
            const dv = await ch.readValue();
            const arr = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
            valueHex = formatHexBytes(arr);
            decodedValue = arr.length === 1 ? `${arr[0]} (0x${valueHex})` : bytesToUtf8(arr);
          } catch {
            decodedValue = 'Чтение запрещено';
          }
        }

        mappedChars.push({
          uuid: ch.uuid,
          name: labelForUuid(ch.uuid),
          properties: props,
          valueHex,
          decodedValue,
        });
      }

      services.push({
        uuid: svc.uuid,
        name: labelForUuid(svc.uuid),
        isPrimary: svc.isPrimary,
        characteristics: mappedChars,
      });
    }
  }

  const now = Date.now();
  return {
    id: `real-ble-${device.id}`,
    protocol: 'ble',
    name: device.name || 'WebBLE Устройство',
    identifier: device.id,
    vendor: 'Web Bluetooth (Аппаратное)',
    rssi: -52,
    rssiHistory: [-52],
    lastSeen: now,
    firstSeen: now,
    source: 'web-bluetooth',
    connectionState: connected ? 'connected' : 'idle',
    favorite: true,
    ble: {
      addressType: 'random',
      txPower: -59,
      advFlags: ['Web Bluetooth GATT'],
      advertisingHex: '02 01 06',
      connectable: true,
      services,
      nativeDevice: device,
    },
  };
}

export async function startWebNfcScan(
  onTagRead: (device: WirelessDevice) => void,
  onError: (msg: string) => void
): Promise<() => void> {
  const NdefReaderCtor = (window as unknown as {
    NDEFReader?: new () => {
      scan: (opts?: { signal?: AbortSignal }) => Promise<void>;
      addEventListener: (
        type: string,
        listener: (ev: {
          serialNumber?: string;
          message?: {
            records?: Array<{
              recordType: string;
              mediaType?: string;
              data?: DataView;
              encoding?: string;
              lang?: string;
            }>;
          };
        }) => void
      ) => void;
    };
  }).NDEFReader;

  if (!NdefReaderCtor) {
    throw new Error('Web NFC API (NDEFReader) поддерживается только в Chrome на Android по HTTPS.');
  }

  const controller = new AbortController();
  const reader = new NdefReaderCtor();

  reader.addEventListener('reading', (event) => {
    const uid = event.serialNumber || `NFC-${Date.now().toString(16).toUpperCase()}`;
    const rawRecords = event.message?.records ?? [];
    const records: NdefRecordItem[] = rawRecords.map((rec) => {
      const bytes = rec.data
        ? Array.from(new Uint8Array(rec.data.buffer, rec.data.byteOffset, rec.data.byteLength))
        : [];
      return {
        tnf: 1,
        tnfLabel: 'Web NFC Record',
        recordType: rec.recordType,
        payloadHex: formatHexBytes(bytes),
        decodedText: bytesToUtf8(bytes),
        lang: rec.lang,
      };
    });

    const now = Date.now();
    onTagRead({
      id: `real-nfc-${uid}`,
      protocol: 'nfc',
      name: `NFC Метка ${uid.slice(0, 8)}`,
      identifier: uid.toUpperCase(),
      vendor: 'Web NFC (Физический тег)',
      rssi: -32,
      rssiHistory: [-32],
      lastSeen: now,
      firstSeen: now,
      source: 'web-nfc',
      connectionState: 'connected',
      favorite: true,
      nfc: {
        technology: 'Web NFC NDEF',
        atqa: 'N/A',
        sak: 'N/A',
        memorySizeBytes: 512,
        usedBytes: records.reduce((acc, r) => acc + r.payloadHex.split(' ').length, 0),
        writable: true,
        locked: false,
        ndefRawHex: records.map((r) => r.payloadHex).join(' ') || '00',
        records,
        memoryPagesHex: [],
      },
    });
  });

  reader.addEventListener('readingerror', () => {
    onError('Ошибка чтения NFC-метки. Поднесите метку ближе к антенне.');
  });

  await reader.scan({ signal: controller.signal });
  return () => controller.abort();
}

export async function writeWebNfcRecord(recordType: 'url' | 'text', value: string): Promise<void> {
  const NdefReaderCtor = (window as unknown as {
    NDEFReader?: new () => {
      write: (msg: { records: Array<{ recordType: string; data: string }> }) => Promise<void>;
    };
  }).NDEFReader;

  if (!NdefReaderCtor) {
    throw new Error('Web NFC запись недоступна в текущем браузере.');
  }

  const writer = new NdefReaderCtor();
  await writer.write({
    records: [{ recordType, data: value }],
  });
}
