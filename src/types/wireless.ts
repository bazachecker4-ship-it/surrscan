export type RadioProtocol = 'ble' | 'nfc' | 'wifi';

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'error';

export type WorkspaceTab = 'scanner' | 'inspector' | 'decoder' | 'agent';

export type SortField = 'rssi' | 'name' | 'lastSeen';

export interface GattCharacteristic {
  uuid: string;
  name: string;
  properties: Array<'read' | 'write' | 'writeWithoutResponse' | 'notify' | 'indicate'>;
  valueHex: string;
  decodedValue: string;
  notifying?: boolean;
  lastUpdated?: number;
}

export interface GattService {
  uuid: string;
  name: string;
  isPrimary: boolean;
  characteristics: GattCharacteristic[];
}

export interface NdefRecordItem {
  id?: string;
  tnf: number;
  tnfLabel: string;
  recordType: string;
  payloadHex: string;
  decodedText: string;
  lang?: string;
}

export interface WifiInfoElement {
  tagId: number;
  tagName: string;
  length: number;
  rawHex: string;
  decoded: string;
}

export interface BleDeviceDetails {
  addressType: 'public' | 'random';
  txPower: number;
  advFlags: string[];
  manufacturerId?: string;
  manufacturerName?: string;
  advertisingHex: string;
  connectable: boolean;
  services: GattService[];
  nativeDevice?: unknown; // BluetoothDevice reference when paired via Web Bluetooth
}

export interface NfcDeviceDetails {
  technology: string; // e.g. 'ISO 14443-A (NTAG215)'
  atqa: string;
  sak: string;
  memorySizeBytes: number;
  usedBytes: number;
  writable: boolean;
  locked: boolean;
  ndefRawHex: string;
  records: NdefRecordItem[];
  memoryPagesHex: string[];
}

export interface WifiDeviceDetails {
  bssid: string;
  ssid: string;
  hidden: boolean;
  channel: number;
  frequencyMhz: number;
  band: '2.4 GHz' | '5 GHz' | '6 GHz';
  bandwidthMhz: 20 | 40 | 80 | 160;
  security: 'WPA3-SAE' | 'WPA2/WPA3' | 'WPA2-PSK' | 'WPA-TKIP' | 'OWE' | 'OPEN';
  cipher: string;
  pmfRequired: boolean;
  wpsEnabled: boolean;
  beaconIntervalMs: number;
  beaconHex: string;
  informationElements: WifiInfoElement[];
  clientsEstimate: number;
}

export interface WirelessDevice {
  id: string;
  protocol: RadioProtocol;
  name: string;
  identifier: string; // MAC, UID, or BSSID
  vendor: string;
  rssi: number;
  rssiHistory: number[];
  lastSeen: number;
  firstSeen: number;
  source: 'lab' | 'web-bluetooth' | 'web-nfc' | 'network-api';
  connectionState: ConnectionState;
  favorite: boolean;
  ble?: BleDeviceDetails;
  nfc?: NfcDeviceDetails;
  wifi?: WifiDeviceDetails;
}

export interface PacketLogEntry {
  id: string;
  timestamp: number;
  protocol: RadioProtocol | 'system';
  deviceId?: string;
  deviceName: string;
  direction: 'rx' | 'tx' | 'info' | 'err';
  summary: string;
  hex?: string;
}

export interface DecodedField {
  label: string;
  value: string;
  offset?: string;
  rawHex?: string;
  note?: string;
}

export interface ProtocolDecodeResult {
  protocol: 'ble-adv' | 'nfc-ndef' | 'wifi-ie' | 'raw-bytes';
  protocolLabel: string;
  valid: boolean;
  byteLength: number;
  summary: string;
  fields: DecodedField[];
  warnings: string[];
  bytes: number[];
  asciiPreview: string;
  crc16Ccitt: string;
}

export interface AgentAnalysisReport {
  protocolIdentified: string;
  deviceSummary: string;
  securityLevel: 'secure' | 'moderate' | 'risk' | 'info';
  securityNotes: string[];
  decodedInsights: Array<{ field: string; meaning: string }>;
  recommendedActions: string[];
  rawMarkdown: string;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}
