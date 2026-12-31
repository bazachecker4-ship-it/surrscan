import type { DecodedField, NdefRecordItem, ProtocolDecodeResult } from '../types/wireless';

const URI_PREFIXES: Record<number, string> = {
  0x00: '',
  0x01: 'http://www.',
  0x02: 'https://www.',
  0x03: 'http://',
  0x04: 'https://',
  0x05: 'tel:',
  0x06: 'mailto:',
  0x07: 'ftp://anonymous:anonymous@',
  0x08: 'ftp://ftp.',
  0x09: 'ftps://',
  0x0a: 'sftp://',
  0x0b: 'smb://',
  0x0c: 'nfs://',
  0x0d: 'ftp://',
  0x0e: 'dav://',
  0x0f: 'news:',
  0x10: 'telnet://',
  0x11: 'imap:',
  0x12: 'rtsp://',
  0x13: 'urn:',
  0x14: 'pop:',
  0x15: 'sip:',
  0x16: 'sips:',
  0x17: 'tftp:',
  0x18: 'btspp://',
  0x19: 'btl2cap://',
  0x1a: 'btgoep://',
  0x1b: 'tcpobex://',
  0x1c: 'irdaobex://',
  0x1d: 'file://',
  0x1e: 'urn:epc:id:',
  0x1f: 'urn:epc:tag:',
  0x20: 'urn:epc:pat:',
  0x21: 'urn:epc:raw:',
  0x22: 'urn:epc:',
  0x23: 'urn:nfc:',
};

const BLE_COMPANY_IDS: Record<number, string> = {
  0x004c: 'Apple, Inc.',
  0x0006: 'Microsoft',
  0x000f: 'Broadcom',
  0x0059: 'Nordic Semiconductor ASA',
  0x0075: 'Samsung Electronics Co. Ltd.',
  0x00e0: 'Google',
  0x0157: 'Anhui Huami (Zepp/Amazfit)',
  0x038f: 'Xiaomi Inc.',
  0x0499: 'Ruuvi Innovations Ltd.',
  0x02e5: 'Espressif Inc.',
};

const BLE_UUID_16_NAMES: Record<number, string> = {
  0x1800: 'Generic Access',
  0x1801: 'Generic Attribute',
  0x180a: 'Device Information',
  0x180d: 'Heart Rate',
  0x180f: 'Battery Service',
  0x1812: 'Human Interface Device (HID)',
  0x181a: 'Environmental Sensing',
  0xfe95: 'Xiaomi Inc. MiBeacon',
  0xfeaa: 'Google Eddystone',
  0xfeed: 'Tile Inc.',
  0xfdf0: 'Google Fast Pair',
};

const BLE_AD_TYPES: Record<number, string> = {
  0x01: 'Flags',
  0x02: 'Incomplete List of 16-bit Service UUIDs',
  0x03: 'Complete List of 16-bit Service UUIDs',
  0x06: 'Incomplete List of 128-bit Service UUIDs',
  0x07: 'Complete List of 128-bit Service UUIDs',
  0x08: 'Shortened Local Name',
  0x09: 'Complete Local Name',
  0x0a: 'Tx Power Level',
  0x16: 'Service Data - 16-bit UUID',
  0x19: 'Appearance',
  0xff: 'Manufacturer Specific Data',
};

const TNF_LABELS: Record<number, string> = {
  0x00: 'Empty',
  0x01: 'NFC Forum Well-Known Type',
  0x02: 'Media-type (RFC 2046)',
  0x03: 'Absolute URI (RFC 3986)',
  0x04: 'NFC Forum External Type',
  0x05: 'Unknown',
  0x06: 'Unchanged (Chunk)',
  0x07: 'Reserved',
};

export function parseHexString(input: string): { bytes: number[]; error?: string } {
  const cleaned = input
    .replace(/0x/gi, '')
    .replace(/[\s,:\-;|]+/g, '')
    .trim();

  if (!cleaned) {
    return { bytes: [], error: 'Пустая строка hex-данных.' };
  }
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    return { bytes: [], error: 'Обнаружены недопустимые символы (допустимы только 0-9, A-F и разделители).' };
  }
  if (cleaned.length % 2 !== 0) {
    return { bytes: [], error: 'Нечётное количество hex-символов: каждый байт должен состоять из 2 символов.' };
  }

  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes.push(parseInt(cleaned.slice(i, i + 2), 16));
  }
  return { bytes };
}

export function formatHexBytes(bytes: number[], separator = ' '): string {
  return bytes.map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0')).join(separator);
}

export function bytesToAscii(bytes: number[]): string {
  return bytes.map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.')).join('');
}

export function bytesToUtf8(bytes: number[]): string {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
  } catch {
    return bytesToAscii(bytes);
  }
}

export function crc16Ccitt(bytes: number[]): string {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= (byte & 0xff) << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return `0x${crc.toString(16).toUpperCase().padStart(4, '0')}`;
}

function formatUuid128(bytes: number[]): string {
  if (bytes.length !== 16) return formatHexBytes(bytes, '');
  const hex = bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0'));
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

export function decodeBleAdvertising(bytes: number[]): ProtocolDecodeResult {
  const fields: DecodedField[] = [];
  const warnings: string[] = [];
  let idx = 0;
  let detectedProtocol = 'Bluetooth LE Advertising';

  while (idx < bytes.length) {
    const len = bytes[idx];
    if (len === 0) break;
    if (idx + 1 + len > bytes.length) {
      warnings.push(`AD-структура на смещении 0x${idx.toString(16).toUpperCase()} усечена (ожидалось ${len} байт).`);
      break;
    }

    const adType = bytes[idx + 1];
    const data = bytes.slice(idx + 2, idx + 1 + len);
    const adTypeName = BLE_AD_TYPES[adType] ?? `AD Type 0x${adType.toString(16).toUpperCase().padStart(2, '0')}`;
    const offsetStr = `0x${idx.toString(16).toUpperCase().padStart(2, '0')}`;

    if (adType === 0x01 && data.length >= 1) {
      const f = data[0];
      const flagNames: string[] = [];
      if (f & 0x01) flagNames.push('LE Limited Discoverable');
      if (f & 0x02) flagNames.push('LE General Discoverable');
      if (f & 0x04) flagNames.push('BR/EDR Not Supported');
      if (f & 0x08) flagNames.push('LE+BR/EDR Controller');
      if (f & 0x10) flagNames.push('LE+BR/EDR Host');
      fields.push({
        label: adTypeName,
        value: flagNames.length ? flagNames.join(', ') : `0x${f.toString(16).toUpperCase()}`,
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if ((adType === 0x02 || adType === 0x03) && data.length >= 2) {
      const uuids: string[] = [];
      for (let j = 0; j + 1 < data.length; j += 2) {
        const uuid16 = data[j] | (data[j + 1] << 8);
        const label = BLE_UUID_16_NAMES[uuid16];
        const hexId = `0x${uuid16.toString(16).toUpperCase().padStart(4, '0')}`;
        uuids.push(label ? `${hexId} (${label})` : hexId);
      }
      fields.push({
        label: adTypeName,
        value: uuids.join(', '),
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if ((adType === 0x06 || adType === 0x07) && data.length >= 16) {
      const uuids: string[] = [];
      for (let j = 0; j + 15 < data.length; j += 16) {
        const leBytes = data.slice(j, j + 16).reverse();
        uuids.push(formatUuid128(leBytes));
      }
      fields.push({
        label: adTypeName,
        value: uuids.join(', '),
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if (adType === 0x08 || adType === 0x09) {
      fields.push({
        label: adTypeName,
        value: bytesToUtf8(data),
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if (adType === 0x0a && data.length >= 1) {
      const signed = data[0] > 127 ? data[0] - 256 : data[0];
      fields.push({
        label: adTypeName,
        value: `${signed} dBm`,
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if (adType === 0x16 && data.length >= 2) {
      const serviceUuid = data[0] | (data[1] << 8);
      const servicePayload = data.slice(2);
      const serviceName = BLE_UUID_16_NAMES[serviceUuid] ?? `0x${serviceUuid.toString(16).toUpperCase().padStart(4, '0')}`;
      fields.push({
        label: `Service Data (${serviceName})`,
        value: formatHexBytes(servicePayload),
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });

      if (serviceUuid === 0xfeaa && servicePayload.length >= 2) {
        const frameType = servicePayload[0];
        if (frameType === 0x10 && servicePayload.length >= 3) {
          detectedProtocol = 'BLE Eddystone-URL';
          const tx = servicePayload[1] > 127 ? servicePayload[1] - 256 : servicePayload[1];
          const schemeMap: Record<number, string> = {
            0x00: 'http://www.',
            0x01: 'https://www.',
            0x02: 'http://',
            0x03: 'https://',
          };
          const url = (schemeMap[servicePayload[2]] ?? '') + bytesToUtf8(servicePayload.slice(3));
          fields.push({ label: 'Eddystone URL', value: `${url} (Tx @0m: ${tx} dBm)`, offset: offsetStr });
        }
      }
    } else if (adType === 0xff && data.length >= 2) {
      const companyId = data[0] | (data[1] << 8);
      const companyHex = `0x${companyId.toString(16).toUpperCase().padStart(4, '0')}`;
      const companyName = BLE_COMPANY_IDS[companyId] ?? 'Unknown Vendor';
      const payload = data.slice(2);

      fields.push({
        label: 'Manufacturer',
        value: `${companyName} (${companyHex})`,
        offset: offsetStr,
        rawHex: formatHexBytes(data.slice(0, 2)),
      });

      // Check Apple iBeacon (0x004C, subtype 0x02, length 0x15)
      if (companyId === 0x004c && payload.length >= 23 && payload[0] === 0x02 && payload[1] === 0x15) {
        detectedProtocol = 'Apple iBeacon (BLE)';
        const uuid = formatUuid128(payload.slice(2, 18));
        const major = (payload[18] << 8) | payload[19];
        const minor = (payload[20] << 8) | payload[21];
        const txPower = payload[22] > 127 ? payload[22] - 256 : payload[22];
        fields.push(
          { label: 'iBeacon UUID', value: uuid, offset: offsetStr },
          { label: 'Major / Minor', value: `${major} / ${minor}`, offset: offsetStr },
          { label: 'Measured Power @1m', value: `${txPower} dBm`, offset: offsetStr }
        );
      } else {
        fields.push({
          label: 'Manufacturer Payload',
          value: formatHexBytes(payload),
          offset: offsetStr,
          rawHex: formatHexBytes(payload),
        });
      }
    } else {
      fields.push({
        label: adTypeName,
        value: `${formatHexBytes(data)} ("${bytesToAscii(data)}")`,
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    }

    idx += 1 + len;
  }

  return {
    protocol: 'ble-adv',
    protocolLabel: detectedProtocol,
    valid: fields.length > 0 && warnings.length === 0,
    byteLength: bytes.length,
    summary: fields.length
      ? `Распознано ${fields.length} полей BLE Advertising (${detectedProtocol}).`
      : 'Не найдено валидных AD-структур Bluetooth LE.',
    fields,
    warnings,
    bytes,
    asciiPreview: bytesToAscii(bytes),
    crc16Ccitt: crc16Ccitt(bytes),
  };
}

export function decodeNdefMessage(bytes: number[]): {
  records: NdefRecordItem[];
  result: ProtocolDecodeResult;
} {
  const fields: DecodedField[] = [];
  const warnings: string[] = [];
  const records: NdefRecordItem[] = [];
  let idx = 0;

  // Skip optional NFC Type 2 TLV wrapper (0x03 <len> ... 0xFE)
  if (bytes.length > 2 && bytes[0] === 0x03) {
    const tlvLen = bytes[1] === 0xff && bytes.length >= 4 ? (bytes[2] << 8) | bytes[3] : bytes[1];
    fields.push({
      label: 'NDEF TLV Обёртка',
      value: `Tag 0x03, длина ${tlvLen} байт`,
      offset: '0x00',
      rawHex: formatHexBytes(bytes.slice(0, bytes[1] === 0xff ? 4 : 2)),
    });
    idx = bytes[1] === 0xff ? 4 : 2;
  }

  let recIndex = 0;
  while (idx < bytes.length) {
    if (bytes[idx] === 0xfe) {
      fields.push({ label: 'TLV Terminator', value: '0xFE (Конец области NDEF)', offset: `0x${idx.toString(16).toUpperCase().padStart(2, '0')}` });
      break;
    }

    const startOffset = idx;
    const header = bytes[idx++];
    const mb = (header & 0x80) !== 0;
    const me = (header & 0x40) !== 0;
    const cf = (header & 0x20) !== 0;
    const sr = (header & 0x10) !== 0;
    const il = (header & 0x08) !== 0;
    const tnf = header & 0x07;

    if (idx >= bytes.length) {
      warnings.push('Неожиданный конец NDEF-заголовка.');
      break;
    }

    const typeLength = bytes[idx++];
    let payloadLength = 0;
    if (sr) {
      if (idx >= bytes.length) {
        warnings.push('Отсутствует длина Short Record payload.');
        break;
      }
      payloadLength = bytes[idx++];
    } else {
      if (idx + 3 >= bytes.length) {
        warnings.push('Отсутствует 4-байтная длина payload.');
        break;
      }
      payloadLength =
        ((bytes[idx] << 24) >>> 0) |
        (bytes[idx + 1] << 16) |
        (bytes[idx + 2] << 8) |
        bytes[idx + 3];
      idx += 4;
    }

    let idLength = 0;
    if (il) {
      if (idx >= bytes.length) {
        warnings.push('Отсутствует ID Length.');
        break;
      }
      idLength = bytes[idx++];
    }

    if (idx + typeLength + idLength + payloadLength > bytes.length) {
      warnings.push(`Запись #${recIndex + 1} усечена за пределами буфера.`);
      break;
    }

    const typeBytes = bytes.slice(idx, idx + typeLength);
    idx += typeLength;
    const idBytes = bytes.slice(idx, idx + idLength);
    idx += idLength;
    const payloadBytes = bytes.slice(idx, idx + payloadLength);
    idx += payloadLength;

    const recordType = bytesToUtf8(typeBytes) || `TNF-${tnf}`;
    const tnfLabel = TNF_LABELS[tnf] ?? 'Unknown';
    let decodedText = bytesToUtf8(payloadBytes);
    let lang: string | undefined;

    if (tnf === 0x01 && recordType === 'U' && payloadBytes.length >= 1) {
      const prefixCode = payloadBytes[0];
      const prefix = URI_PREFIXES[prefixCode] ?? '';
      decodedText = prefix + bytesToUtf8(payloadBytes.slice(1));
    } else if (tnf === 0x01 && recordType === 'T' && payloadBytes.length >= 1) {
      const status = payloadBytes[0];
      const langLen = status & 0x3f;
      if (1 + langLen <= payloadBytes.length) {
        lang = bytesToUtf8(payloadBytes.slice(1, 1 + langLen));
        decodedText = bytesToUtf8(payloadBytes.slice(1 + langLen));
      }
    }

    const flagsStr = [mb ? 'MB' : '', me ? 'ME' : '', cf ? 'CF' : '', sr ? 'SR' : '', il ? 'IL' : '']
      .filter(Boolean)
      .join('|');

    recIndex++;
    const offsetHex = `0x${startOffset.toString(16).toUpperCase().padStart(2, '0')}`;
    fields.push(
      {
        label: `Запись #${recIndex} · Заголовок`,
        value: `${tnfLabel} · Тип "${recordType}" · Флаги [${flagsStr}]`,
        offset: offsetHex,
        rawHex: formatHexBytes([header, typeLength]),
      },
      {
        label: `Запись #${recIndex} · Полезная нагрузка`,
        value: lang ? `[${lang}] ${decodedText}` : decodedText,
        offset: offsetHex,
        rawHex: formatHexBytes(payloadBytes),
      }
    );

    records.push({
      id: idBytes.length ? bytesToUtf8(idBytes) : undefined,
      tnf,
      tnfLabel,
      recordType,
      payloadHex: formatHexBytes(payloadBytes),
      decodedText,
      lang,
    });

    if (me) break;
  }

  return {
    records,
    result: {
      protocol: 'nfc-ndef',
      protocolLabel: 'NFC Forum NDEF',
      valid: records.length > 0 && warnings.length === 0,
      byteLength: bytes.length,
      summary: records.length
        ? `Декодировано NDEF-записей: ${records.length} (${records.map((r) => `${r.recordType}: ${r.decodedText}`).join('; ')}).`
        : 'Не удалось распознать NDEF-записи.',
      fields,
      warnings,
      bytes,
      asciiPreview: bytesToAscii(bytes),
      crc16Ccitt: crc16Ccitt(bytes),
    },
  };
}

export function encodeNdefUriRecord(uri: string, wrapTlv = false): number[] {
  let prefixCode = 0x00;
  let rest = uri.trim();

  for (const [codeStr, prefix] of Object.entries(URI_PREFIXES)) {
    const code = Number(codeStr);
    if (code !== 0 && prefix && rest.startsWith(prefix)) {
      prefixCode = code;
      rest = rest.slice(prefix.length);
      break;
    }
  }

  const restBytes = Array.from(new TextEncoder().encode(rest));
  const payload = [prefixCode, ...restBytes];
  const sr = payload.length < 256;
  const header = 0x80 | 0x40 | (sr ? 0x10 : 0x00) | 0x01; // MB | ME | SR? | TNF=0x01
  const record = sr
    ? [header, 0x01, payload.length, 0x55, ...payload] // 0x55 = 'U'
    : [
        header,
        0x01,
        (payload.length >>> 24) & 0xff,
        (payload.length >>> 16) & 0xff,
        (payload.length >>> 8) & 0xff,
        payload.length & 0xff,
        0x55,
        ...payload,
      ];

  if (!wrapTlv) return record;
  if (record.length < 255) {
    return [0x03, record.length, ...record, 0xfe];
  }
  return [0x03, 0xff, (record.length >> 8) & 0xff, record.length & 0xff, ...record, 0xfe];
}

export function encodeNdefTextRecord(text: string, lang = 'ru', wrapTlv = false): number[] {
  const langBytes = Array.from(new TextEncoder().encode(lang.slice(0, 63)));
  const textBytes = Array.from(new TextEncoder().encode(text));
  const status = langBytes.length & 0x3f;
  const payload = [status, ...langBytes, ...textBytes];
  const sr = payload.length < 256;
  const header = 0x80 | 0x40 | (sr ? 0x10 : 0x00) | 0x01;
  const record = sr
    ? [header, 0x01, payload.length, 0x54, ...payload] // 0x54 = 'T'
    : [
        header,
        0x01,
        (payload.length >>> 24) & 0xff,
        (payload.length >>> 16) & 0xff,
        (payload.length >>> 8) & 0xff,
        payload.length & 0xff,
        0x54,
        ...payload,
      ];

  if (!wrapTlv) return record;
  return [0x03, record.length, ...record, 0xfe];
}

const WIFI_IE_NAMES: Record<number, string> = {
  0x00: 'SSID Parameter Set',
  0x01: 'Supported Rates',
  0x03: 'DS Parameter Set (Channel)',
  0x05: 'TIM (Traffic Indication Map)',
  0x07: 'Country Information',
  0x2d: 'HT Capabilities (802.11n)',
  0x30: 'RSN Information (WPA2/WPA3)',
  0x32: 'Extended Supported Rates',
  0xbf: 'VHT Capabilities (802.11ac)',
  0xdd: 'Vendor Specific',
};

const RSN_CIPHERS: Record<number, string> = {
  1: 'WEP-40',
  2: 'TKIP (Legacy)',
  4: 'CCMP-128 (AES)',
  5: 'WEP-104',
  8: 'GCMP-128',
  9: 'GCMP-256',
};

const RSN_AKMS: Record<number, string> = {
  1: '802.1X (Enterprise)',
  2: 'PSK (WPA2-Personal)',
  6: 'PSK SHA-256',
  8: 'SAE (WPA3-Personal)',
  18: 'OWE (Enhanced Open)',
};

export function decodeWifiBeaconFrame(bytes: number[]): ProtocolDecodeResult {
  const fields: DecodedField[] = [];
  const warnings: string[] = [];
  let idx = 0;

  while (idx < bytes.length) {
    if (idx + 1 >= bytes.length) {
      warnings.push(`Неполный заголовок IE на смещении 0x${idx.toString(16).toUpperCase()}.`);
      break;
    }

    const tagId = bytes[idx];
    const len = bytes[idx + 1];
    const offsetStr = `0x${idx.toString(16).toUpperCase().padStart(2, '0')}`;
    if (idx + 2 + len > bytes.length) {
      warnings.push(`Information Element 0x${tagId.toString(16).toUpperCase()} усечён.`);
      break;
    }

    const data = bytes.slice(idx + 2, idx + 2 + len);
    const tagName = WIFI_IE_NAMES[tagId] ?? `IE Tag 0x${tagId.toString(16).toUpperCase().padStart(2, '0')}`;

    if (tagId === 0x00) {
      fields.push({
        label: tagName,
        value: data.length === 0 ? '<Hidden SSID>' : bytesToUtf8(data),
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if (tagId === 0x01 || tagId === 0x32) {
      const rates = data.map((b) => `${((b & 0x7f) * 0.5).toFixed(1).replace(/\.0$/, '')} Mbps${b & 0x80 ? '*' : ''}`);
      fields.push({
        label: tagName,
        value: rates.join(', '),
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if (tagId === 0x03 && data.length >= 1) {
      fields.push({
        label: tagName,
        value: `Канал ${data[0]}`,
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if (tagId === 0x07 && data.length >= 3) {
      const country = bytesToAscii(data.slice(0, 2));
      fields.push({
        label: tagName,
        value: `Код страны: ${country}`,
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if (tagId === 0x30 && data.length >= 8) {
      const version = data[0] | (data[1] << 8);
      const groupCipher = RSN_CIPHERS[data[5]] ?? `Type-${data[5]}`;
      const pairwiseCount = data[6] | (data[7] << 8);
      const pairwiseCiphers: string[] = [];
      let ptr = 8;
      for (let i = 0; i < pairwiseCount && ptr + 3 < data.length; i++) {
        pairwiseCiphers.push(RSN_CIPHERS[data[ptr + 3]] ?? `Type-${data[ptr + 3]}`);
        ptr += 4;
      }
      const akmSuites: string[] = [];
      if (ptr + 1 < data.length) {
        const akmCount = data[ptr] | (data[ptr + 1] << 8);
        ptr += 2;
        for (let i = 0; i < akmCount && ptr + 3 < data.length; i++) {
          akmSuites.push(RSN_AKMS[data[ptr + 3]] ?? `AKM-${data[ptr + 3]}`);
          ptr += 4;
        }
      }
      fields.push({
        label: tagName,
        value: `RSN v${version} · Group: ${groupCipher} · Pairwise: ${pairwiseCiphers.join(', ') || 'n/a'} · Auth: ${akmSuites.join(', ') || 'n/a'}`,
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else if (tagId === 0xdd && data.length >= 4) {
      const oui = formatHexBytes(data.slice(0, 3), ':');
      const vType = data[3];
      const vendorLabel = oui === '00:50:F2' && vType === 0x04 ? 'Microsoft WPS' : `OUI ${oui} (Type ${vType})`;
      fields.push({
        label: tagName,
        value: vendorLabel,
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    } else {
      fields.push({
        label: tagName,
        value: `${len} байт (${formatHexBytes(data.slice(0, 12))}${data.length > 12 ? '…' : ''})`,
        offset: offsetStr,
        rawHex: formatHexBytes(data),
      });
    }

    idx += 2 + len;
  }

  return {
    protocol: 'wifi-ie',
    protocolLabel: 'Wi-Fi 802.11 Information Elements',
    valid: fields.length > 0 && warnings.length === 0,
    byteLength: bytes.length,
    summary: fields.length
      ? `Распознано ${fields.length} информационных элементов IEEE 802.11.`
      : 'Не найдено валидных элементов IEEE 802.11.',
    fields,
    warnings,
    bytes,
    asciiPreview: bytesToAscii(bytes),
    crc16Ccitt: crc16Ccitt(bytes),
  };
}

export function inspectRawBytes(bytes: number[]): ProtocolDecodeResult {
  const fields: DecodedField[] = [
    { label: 'Длина буфера', value: `${bytes.length} байт (${bytes.length * 8} бит)` },
    { label: 'ASCII', value: bytesToAscii(bytes) || '—' },
    { label: 'UTF-8', value: bytesToUtf8(bytes) || '—' },
    { label: 'CRC-16/CCITT', value: crc16Ccitt(bytes) },
  ];

  if (bytes.length >= 2) {
    const u16le = bytes[0] | (bytes[1] << 8);
    const u16be = (bytes[0] << 8) | bytes[1];
    fields.push({ label: 'uint16 (LE / BE)', value: `${u16le} / ${u16be}` });
  }
  if (bytes.length >= 4) {
    const dv = new DataView(new Uint8Array(bytes.slice(0, 4)).buffer);
    fields.push({
      label: 'uint32 (LE / BE)',
      value: `${dv.getUint32(0, true)} / ${dv.getUint32(0, false)}`,
    });
    fields.push({
      label: 'float32 (LE / BE)',
      value: `${dv.getFloat32(0, true).toFixed(4)} / ${dv.getFloat32(0, false).toFixed(4)}`,
    });
  }

  return {
    protocol: 'raw-bytes',
    protocolLabel: 'Raw Binary / Endianness Inspector',
    valid: bytes.length > 0,
    byteLength: bytes.length,
    summary: `Бинарный анализ буфера длиной ${bytes.length} байт.`,
    fields,
    warnings: [],
    bytes,
    asciiPreview: bytesToAscii(bytes),
    crc16Ccitt: crc16Ccitt(bytes),
  };
}

export function autoDecodeHex(
  hexInput: string,
  mode: 'auto' | 'ble-adv' | 'nfc-ndef' | 'wifi-ie' | 'raw-bytes' = 'auto'
): ProtocolDecodeResult {
  const parsed = parseHexString(hexInput);
  if (parsed.error || parsed.bytes.length === 0) {
    return {
      protocol: 'raw-bytes',
      protocolLabel: 'Ошибка разбора Hex',
      valid: false,
      byteLength: 0,
      summary: parsed.error ?? 'Нет данных для декодирования.',
      fields: [],
      warnings: [parsed.error ?? 'Введите чётную последовательность hex-байт.'],
      bytes: [],
      asciiPreview: '',
      crc16Ccitt: '0x0000',
    };
  }

  const bytes = parsed.bytes;

  if (mode === 'ble-adv') return decodeBleAdvertising(bytes);
  if (mode === 'nfc-ndef') return decodeNdefMessage(bytes).result;
  if (mode === 'wifi-ie') return decodeWifiBeaconFrame(bytes);
  if (mode === 'raw-bytes') return inspectRawBytes(bytes);

  // Auto-detection heuristic:
  // 1. NDEF TLV (0x03 <len> ... 0xFE) or NDEF well-known record header (MB|ME|SR|TNF=1 -> 0xD1/0x91/0x51/0xD2)
  if (
    (bytes[0] === 0x03 && bytes.length > 3) ||
    ((bytes[0] & 0x80) !== 0 && (bytes[0] & 0x07) >= 1 && (bytes[0] & 0x07) <= 4 && bytes.length >= 4 && bytes[1] <= 16)
  ) {
    const ndef = decodeNdefMessage(bytes);
    if (ndef.records.length > 0) return ndef.result;
  }

  // 2. Wi-Fi IE starts with SSID Tag 0x00 <len <= 32> followed by valid tag sequence
  if (bytes[0] === 0x00 && bytes.length >= 2 && bytes[1] <= 32 && 2 + bytes[1] < bytes.length) {
    const wifi = decodeWifiBeaconFrame(bytes);
    if (wifi.valid && wifi.fields.length >= 2) return wifi;
  }

  // 3. BLE AD structures: length + adType + data summing cleanly to buffer
  if (bytes.length >= 3 && bytes[0] > 0 && bytes[0] + 1 <= bytes.length) {
    const ble = decodeBleAdvertising(bytes);
    if (ble.valid) return ble;
  }

  return inspectRawBytes(bytes);
}
