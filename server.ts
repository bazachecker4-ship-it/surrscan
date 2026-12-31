import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '2mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY не настроен на сервере.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const SYSTEM_INSTRUCTION = `Ты — ведущий инженер-аналитик по беспроводным протоколам и RF-безопасности (Bluetooth Low Energy GATT/Advertising, NFC ISO-14443/NDEF/MIFARE, Wi-Fi IEEE 802.11 Beacon/RSN/IE).
Отвечай строго на русском языке, технически точно, лаконично и по делу.
Помогай пользователю:
1. Определять протокол, формат фрейма, производителя и назначение устройства по hex-дампу, UUID или параметрам.
2. Декодировать структуры байтов (AD-структуры BLE, записи NDEF, элементы IE/RSN Wi-Fi, little/big endian значения).
3. Оценивать уровень защищённости (шифрование, PMF, WPS, открытые GATT-характеристики на запись, незаблокированные NFC-теги).
4. Предлагать конкретные безопасные шаги для дальнейшего изучения и взаимодействия (какие GATT-характеристики прочитать/записать, какие NDEF-записи проверить).
Запрещено придумывать несуществующие данные — опирайся только на переданный контекст и известные спецификации стандартов.`;

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    agentConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/agent/analyze', async (req: Request, res: Response) => {
  try {
    const { device, rawHex, decodedSummary } = req.body ?? {};
    if (!device && !rawHex) {
      res.status(400).json({ error: 'Передайте данные устройства или hex-последовательность для анализа.' });
      return;
    }

    const ai = getGeminiClient();
    const promptParts: string[] = [
      'Проведи глубокий технический анализ беспроводного объекта и сформируй структурированный отчёт.',
    ];

    if (device) {
      promptParts.push(`Данные устройства:\n${JSON.stringify(device, null, 2)}`);
    }
    if (rawHex) {
      promptParts.push(`Сырой HEX-пакет:\n${rawHex}`);
    }
    if (decodedSummary) {
      promptParts.push(`Результат первичного декодера:\n${JSON.stringify(decodedSummary, null, 2)}`);
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: promptParts.join('\n\n'),
      system_instruction: SYSTEM_INSTRUCTION,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            protocolIdentified: {
              type: 'string',
              description: 'Определённый протокол и профиль (например, BLE GATT Environmental Sensor или ISO 14443-A NTAG215).',
            },
            deviceSummary: {
              type: 'string',
              description: 'Краткое техническое резюме о назначении устройства или пакета (2-3 предложения).',
            },
            securityLevel: {
              type: 'string',
              enum: ['secure', 'moderate', 'risk', 'info'],
              description: 'Оценка безопасности конфигурации.',
            },
            securityNotes: {
              type: 'array',
              items: { type: 'string' },
              description: 'Конкретные замечания по безопасности (отсутствие PMF, открытая запись GATT, WPS и т.д.).',
            },
            decodedInsights: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  field: { type: 'string' },
                  meaning: { type: 'string' },
                },
                required: ['field', 'meaning'],
              },
              description: 'Разбор ключевых байтов, UUID, полей или флагов.',
            },
            recommendedActions: {
              type: 'array',
              items: { type: 'string' },
              description: 'Практические шаги для подключения, изучения или управления.',
            },
            rawMarkdown: {
              type: 'string',
              description: 'Подробный технический комментарий в формате Markdown.',
            },
          },
          required: [
            'protocolIdentified',
            'deviceSummary',
            'securityLevel',
            'securityNotes',
            'decodedInsights',
            'recommendedActions',
            'rawMarkdown',
          ],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: 'ИИ-агент вернул пустой ответ.' });
      return;
    }

    const parsed = JSON.parse(text);
    res.json(parsed);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Внутренняя ошибка при анализе.';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
});

app.post('/api/agent/chat', async (req: Request, res: Response) => {
  try {
    const { message, contextDevice, history } = req.body ?? {};
    if (!message || typeof message !== 'string') {
      res.status(400).json({ error: 'Поле message обязательно.' });
      return;
    }

    const ai = getGeminiClient();

    const historyText = Array.isArray(history) && history.length > 0
      ? history
          .slice(-6)
          .map((m: { role: string; content: string }) => `${m.role === 'user' ? 'Пользователь' : 'Агент'}: ${m.content}`)
          .join('\n')
      : '';

    const contextBlock = contextDevice
      ? `Текущий контекст выбранного устройства:\n${JSON.stringify(contextDevice, null, 2)}`
      : 'Устройство в инспекторе не выбрано (общий вопрос по протоколам BLE/NFC/Wi-Fi).';

    const fullPrompt = [
      contextBlock,
      historyText ? `История диалога:\n${historyText}` : '',
      `Запрос пользователя: ${message}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const stream = await ai.interactions.create({
      model: 'gemini-helium',
      input: fullPrompt,
      system_instruction: SYSTEM_INSTRUCTION,
      stream: true,
      store: false,
    });

    for await (const event of stream) {
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        res.write(`data: ${JSON.stringify({ delta: event.delta.text })}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Ошибка потокового ответа ИИ-агента.';
    if (!res.headersSent) {
      const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({ error: message });
    } else {
      res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
      res.end();
    }
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RadioSpectr server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
