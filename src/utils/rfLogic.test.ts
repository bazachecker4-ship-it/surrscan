import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateDistanceMeters,
  filterAndSortDevices,
  lookupOuiVendor,
  rssiToSignalQuality,
  wifiChannelToFrequency,
} from './rfLogic';
import type { WirelessDevice } from '../types/wireless';

test('estimateDistanceMeters returns plausible path-loss distance', () => {
  assert.equal(estimateDistanceMeters(-59, -59), 1);
  assert.ok(estimateDistanceMeters(-85, -59) > 10);
  assert.ok(estimateDistanceMeters(-35, -59) < 0.5);
});

test('wifiChannelToFrequency maps 2.4 GHz and 5 GHz channels accurately', () => {
  assert.equal(wifiChannelToFrequency(1), 2412);
  assert.equal(wifiChannelToFrequency(6), 2437);
  assert.equal(wifiChannelToFrequency(14), 2484);
  assert.equal(wifiChannelToFrequency(36), 5180);
  assert.equal(wifiChannelToFrequency(149), 5745);
});

test('lookupOuiVendor identifies known OUI prefixes regardless of case or hyphens', () => {
  assert.equal(lookupOuiVendor('24-0a-c4-11-22-33'), 'Espressif Inc.');
  assert.equal(lookupOuiVendor('80:E1:26:AA:BB:CC'), 'Flipper Devices Inc.');
});

test('rssiToSignalQuality classifies signal strength tiers', () => {
  assert.equal(rssiToSignalQuality(-45).label, 'Отличный');
  assert.equal(rssiToSignalQuality(-64).label, 'Хороший');
  assert.equal(rssiToSignalQuality(-78).label, 'Средний');
  assert.equal(rssiToSignalQuality(-92).label, 'Слабый');
});

test('filterAndSortDevices prioritizes favorites and filters by protocol/query', () => {
  const base: WirelessDevice[] = [
    {
      id: '1',
      protocol: 'ble',
      name: 'ESP32 Sensor',
      identifier: '24:0A:C4:01:02:03',
      vendor: 'Espressif Inc.',
      rssi: -68,
      rssiHistory: [-68],
      lastSeen: 1000,
      firstSeen: 500,
      source: 'lab',
      connectionState: 'idle',
      favorite: false,
    },
    {
      id: '2',
      protocol: 'wifi',
      name: 'Office-5G',
      identifier: '74:AC:B9:44:55:66',
      vendor: 'Ubiquiti Inc.',
      rssi: -52,
      rssiHistory: [-52],
      lastSeen: 900,
      firstSeen: 500,
      source: 'lab',
      connectionState: 'idle',
      favorite: false,
    },
    {
      id: '3',
      protocol: 'ble',
      name: 'Nordic Beacon',
      identifier: 'DE:AD:BE:00:00:01',
      vendor: 'Nordic Semiconductor',
      rssi: -80,
      rssiHistory: [-80],
      lastSeen: 1100,
      firstSeen: 500,
      source: 'lab',
      connectionState: 'idle',
      favorite: true,
    },
  ];

  const bleOnly = filterAndSortDevices(base, { protocol: 'ble', query: '', sortBy: 'rssi' });
  assert.equal(bleOnly.length, 2);
  assert.equal(bleOnly[0].id, '3'); // favorite first

  const searched = filterAndSortDevices(base, { protocol: 'all', query: 'ubiquiti', sortBy: 'rssi' });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, '2');
});
