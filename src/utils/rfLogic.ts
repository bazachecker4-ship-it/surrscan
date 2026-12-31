import type { RadioProtocol, SortField, WirelessDevice } from '../types/wireless';

const OUI_VENDORS: Record<string, string> = {
  'AC:DE:48': 'Apple, Inc.',
  'F0:18:98': 'Apple, Inc.',
  'D8:BB:C1': 'Apple, Inc.',
  '24:0A:C4': 'Espressif Inc.',
  '3C:71:BF': 'Espressif Inc.',
  'E4:B0:63': 'Espressif Inc.',
  'DE:AD:BE': 'Nordic Semiconductor',
  'C4:7C:8D': 'Xiaomi Electronics',
  '58:2D:34': 'Xiaomi Electronics',
  '80:E1:26': 'Flipper Devices Inc.',
  '74:AC:B9': 'Ubiquiti Inc.',
  'F4:92:BF': 'Ubiquiti Inc.',
  '50:C7:BF': 'TP-Link Technologies',
  '04:5E:A4': 'NXP Semiconductors',
  'E0:04:01': 'NXP Semiconductors (NTAG)',
  'B8:27:EB': 'Raspberry Pi Foundation',
  'DC:A6:32': 'Raspberry Pi Trading',
  '30:AE:A4': 'Espressif Systems',
  'A4:83:E7': 'Apple, Inc.',
  '3C:22:FB': 'Apple, Inc.',
};

export function lookupOuiVendor(identifier: string): string {
  const normalized = identifier.toUpperCase().replace(/-/g, ':');
  const prefix = normalized.slice(0, 8);
  return OUI_VENDORS[prefix] ?? 'Неизвестный производитель';
}

export function estimateDistanceMeters(
  rssi: number,
  txPowerAt1m = -59,
  pathLossExponent = 2.2
): number {
  if (rssi >= 0) return 0.1;
  const ratio = (txPowerAt1m - rssi) / (10 * pathLossExponent);
  const meters = Math.pow(10, ratio);
  return Math.max(0.1, Math.min(120, Math.round(meters * 10) / 10));
}

export function rssiToSignalQuality(rssi: number): {
  percent: number;
  label: 'Отличный' | 'Хороший' | 'Средний' | 'Слабый';
  tone: 'emerald' | 'cyan' | 'amber' | 'rose';
} {
  const clamped = Math.max(-100, Math.min(-25, rssi));
  const percent = Math.round(((clamped + 100) / 75) * 100);
  if (rssi >= -55) return { percent, label: 'Отличный', tone: 'emerald' };
  if (rssi >= -70) return { percent, label: 'Хороший', tone: 'cyan' };
  if (rssi >= -83) return { percent, label: 'Средний', tone: 'amber' };
  return { percent, label: 'Слабый', tone: 'rose' };
}

export function wifiChannelToFrequency(channel: number): number {
  if (channel >= 1 && channel <= 13) return 2407 + channel * 5;
  if (channel === 14) return 2484;
  if (channel >= 36 && channel <= 177) return 5000 + channel * 5;
  return 2412;
}

export function filterAndSortDevices(
  devices: WirelessDevice[],
  options: {
    protocol: RadioProtocol | 'all';
    query: string;
    sortBy: SortField;
    favoritesOnly?: boolean;
  }
): WirelessDevice[] {
  const q = options.query.trim().toLowerCase();

  const filtered = devices.filter((d) => {
    if (options.protocol !== 'all' && d.protocol !== options.protocol) return false;
    if (options.favoritesOnly && !d.favorite) return false;
    if (!q) return true;

    const searchable = [
      d.name,
      d.identifier,
      d.vendor,
      d.protocol,
      d.wifi?.ssid ?? '',
      d.wifi?.security ?? '',
      d.nfc?.technology ?? '',
    ]
      .join(' ')
      .toLowerCase();

    return searchable.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    if (options.sortBy === 'rssi') return b.rssi - a.rssi;
    if (options.sortBy === 'name') return a.name.localeCompare(b.name, 'ru');
    return b.lastSeen - a.lastSeen;
  });
}

export function formatDeviceReportMarkdown(device: WirelessDevice): string {
  const lines: string[] = [
    `# Отчёт устройства: ${device.name}`,
    `- **Протокол**: ${device.protocol.toUpperCase()}`,
    `- **Идентификатор (MAC / UID / BSSID)**: \`${device.identifier}\``,
    `- **Производитель**: ${device.vendor}`,
    `- **Уровень сигнала (RSSI)**: ${device.rssi} dBm (~${estimateDistanceMeters(device.rssi)} м)`,
    `- **Состояние подключения**: ${device.connectionState}`,
    '',
  ];

  if (device.ble) {
    lines.push('## Bluetooth LE Параметры');
    lines.push(`- Тип адреса: ${device.ble.addressType}`);
    lines.push(`- Tx Power: ${device.ble.txPower} dBm`);
    lines.push(`- Флаги: ${device.ble.advFlags.join(', ')}`);
    lines.push(`- Advertising HEX: \`${device.ble.advertisingHex}\``);
    lines.push(`- GATT Сервисов: ${device.ble.services.length}`);
    for (const svc of device.ble.services) {
      lines.push(`  - **${svc.name}** (\`${svc.uuid}\`)`);
      for (const ch of svc.characteristics) {
        lines.push(`    - ${ch.name} (\`${ch.uuid}\`) [${ch.properties.join(', ')}]: \`${ch.valueHex}\` -> ${ch.decodedValue}`);
      }
    }
  }

  if (device.nfc) {
    lines.push('## NFC Параметры');
    lines.push(`- Технология: ${device.nfc.technology}`);
    lines.push(`- ATQA / SAK: \`${device.nfc.atqa}\` / \`${device.nfc.sak}\``);
    lines.push(`- Память: ${device.nfc.usedBytes} / ${device.nfc.memorySizeBytes} байт`);
    lines.push(`- NDEF HEX: \`${device.nfc.ndefRawHex}\``);
    for (const rec of device.nfc.records) {
      lines.push(`  - Запись (${rec.recordType}): ${rec.decodedText}`);
    }
  }

  if (device.wifi) {
    lines.push('## Wi-Fi 802.11 Параметры');
    lines.push(`- SSID: ${device.wifi.hidden ? '<Скрыта>' : device.wifi.ssid}`);
    lines.push(`- Канал / Частота: ${device.wifi.channel} (${device.wifi.frequencyMhz} МГц, ${device.wifi.band}, ${device.wifi.bandwidthMhz} МГц)`);
    lines.push(`- Безопасность: ${device.wifi.security} (${device.wifi.cipher})`);
    lines.push(`- PMF: ${device.wifi.pmfRequired ? 'Да' : 'Нет'} | WPS: ${device.wifi.wpsEnabled ? 'Включён' : 'Отключён'}`);
    lines.push(`- Beacon HEX: \`${device.wifi.beaconHex}\``);
  }

  return lines.join('\n');
}
