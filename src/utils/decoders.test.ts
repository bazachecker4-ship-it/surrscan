import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoDecodeHex,
  crc16Ccitt,
  decodeBleAdvertising,
  decodeNdefMessage,
  decodeWifiBeaconFrame,
  encodeNdefTextRecord,
  encodeNdefUriRecord,
  parseHexString,
} from './decoders';

test('parseHexString parses spaced/prefixed hex and rejects invalid input', () => {
  const ok = parseHexString('0x02 0x01, 06:1A');
  assert.equal(ok.error, undefined);
  assert.deepEqual(ok.bytes, [0x02, 0x01, 0x06, 0x1a]);

  const odd = parseHexString('02016');
  assert.ok(odd.error);

  const bad = parseHexString('02 ZZ');
  assert.ok(bad.error);
});

test('decodeBleAdvertising decodes Flags, Local Name, and Apple iBeacon', () => {
  // Flags (02 01 06) + iBeacon Manufacturer Specific (1A FF 4C00 02 15 + 16-byte UUID + Major 0x000A + Minor 0x0014 + TxPower 0xC5 (-59))
  const hex =
    '02 01 06 ' +
    '1A FF 4C 00 02 15 ' +
    'E2 C5 6D B5 DF FB 48 D2 B0 60 D0 F5 A7 10 96 E0 ' +
    '00 0A 00 14 C5';
  const { bytes } = parseHexString(hex);
  const res = decodeBleAdvertising(bytes);

  assert.equal(res.valid, true);
  assert.equal(res.protocolLabel, 'Apple iBeacon (BLE)');
  assert.ok(res.fields.some((f) => f.label === 'Major / Minor' && f.value === '10 / 20'));
  assert.ok(res.fields.some((f) => f.label === 'Measured Power @1m' && f.value === '-59 dBm'));
});

test('encodeNdefUriRecord and decodeNdefMessage round-trip URI with TLV wrapper', () => {
  const encoded = encodeNdefUriRecord('https://example.com/lab', true);
  const { records, result } = decodeNdefMessage(encoded);

  assert.equal(result.valid, true);
  assert.equal(records.length, 1);
  assert.equal(records[0].recordType, 'U');
  assert.equal(records[0].decodedText, 'https://example.com/lab');
});

test('encodeNdefTextRecord and decodeNdefMessage round-trip UTF-8 Russian text', () => {
  const encoded = encodeNdefTextRecord('Ключ доступа #42', 'ru', false);
  const { records, result } = decodeNdefMessage(encoded);

  assert.equal(result.valid, true);
  assert.equal(records.length, 1);
  assert.equal(records[0].recordType, 'T');
  assert.equal(records[0].lang, 'ru');
  assert.equal(records[0].decodedText, 'Ключ доступа #42');
});

test('decodeWifiBeaconFrame decodes SSID, Channel, and RSN WPA3-SAE', () => {
  // Tag 0x00 len 6 "LabAP5" | Tag 0x03 len 1 ch 6 | Tag 0x30 RSN (ver 1, group CCMP(4), 1 pairwise CCMP(4), 1 AKM SAE(8))
  const hex =
    '00 06 4C 61 62 41 50 35 ' +
    '03 01 06 ' +
    '30 14 01 00 00 0F AC 04 01 00 00 0F AC 04 01 00 00 0F AC 08 00 00';
  const { bytes } = parseHexString(hex);
  const res = decodeWifiBeaconFrame(bytes);

  assert.equal(res.valid, true);
  assert.ok(res.fields.some((f) => f.label === 'SSID Parameter Set' && f.value === 'LabAP5'));
  assert.ok(res.fields.some((f) => f.value === 'Канал 6'));
  assert.ok(res.fields.some((f) => f.label.includes('RSN') && f.value.includes('SAE (WPA3-Personal)')));
});

test('autoDecodeHex automatically classifies BLE, NDEF, and Wi-Fi frames', () => {
  const ndefHex = 'D1 01 0B 55 04 67 6F 6F 67 6C 65 2E 63 6F 6D';
  assert.equal(autoDecodeHex(ndefHex, 'auto').protocol, 'nfc-ndef');

  const bleHex = '02 01 06 07 09 4E 6F 72 64 69 63';
  assert.equal(autoDecodeHex(bleHex, 'auto').protocol, 'ble-adv');

  const wifiHex = '00 04 54 65 73 74 03 01 0B';
  assert.equal(autoDecodeHex(wifiHex, 'auto').protocol, 'wifi-ie');
});

test('crc16Ccitt computes standard CCITT-FALSE checksum', () => {
  const { bytes } = parseHexString('31 32 33 34 35 36 37 38 39'); // "123456789"
  assert.equal(crc16Ccitt(bytes), '0x29B1');
});
