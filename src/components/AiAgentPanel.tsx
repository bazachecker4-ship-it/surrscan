import { useState } from 'react';
import { Bot, Send, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import type {
  AgentAnalysisReport,
  AgentChatMessage,
  ProtocolDecodeResult,
  WirelessDevice,
} from '../types/wireless';

interface AiAgentPanelProps {
  selectedDevice: WirelessDevice | null;
  pendingHex: string | null;
  pendingDecodeResult: ProtocolDecodeResult | null;
}

export function AiAgentPanel({
  selectedDevice,
  pendingHex,
  pendingDecodeResult,
}: AiAgentPanelProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [report, setReport] = useState<AgentAnalysisReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [messages, setMessages] = useState<AgentChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      timestamp: Date.now(),
      content:
        'Готов к анализу беспроводных протоколов. Выберите устройство или передайте HEX-фрейм — я разберу структуру пакета, оценю безопасность и подскажу команды для подключения.',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [streaming, setStreaming] = useState(false);

  const runDeepAnalysis = async () => {
    if (!selectedDevice && !pendingHex) {
      setErrorMsg('Сначала выберите устройство в сканере или откройте пакет в декодере.');
      return;
    }

    setAnalyzing(true);
    setErrorMsg(null);

    try {
      const payload = {
        device: selectedDevice
          ? {
              name: selectedDevice.name,
              protocol: selectedDevice.protocol,
              identifier: selectedDevice.identifier,
              vendor: selectedDevice.vendor,
              rssi: selectedDevice.rssi,
              ble: selectedDevice.ble
                ? {
                    advertisingHex: selectedDevice.ble.advertisingHex,
                    services: selectedDevice.ble.services,
                  }
                : undefined,
              nfc: selectedDevice.nfc,
              wifi: selectedDevice.wifi,
            }
          : undefined,
        rawHex:
          pendingHex ??
          selectedDevice?.ble?.advertisingHex ??
          selectedDevice?.nfc?.ndefRawHex ??
          selectedDevice?.wifi?.beaconHex,
        decodedSummary: pendingDecodeResult?.fields,
      };

      const res = await fetch('/api/agent/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Ошибка сервера (${res.status})`);
      }
      setReport(data as AgentAnalysisReport);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось выполнить анализ.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || streaming) return;

    const userMsg: AgentChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };

    const assistantId = `a-${Date.now() + 1}`;
    const assistantMsg: AgentChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setChatInput('');
    setStreaming(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          contextDevice: selectedDevice
            ? {
                name: selectedDevice.name,
                protocol: selectedDevice.protocol,
                identifier: selectedDevice.identifier,
                vendor: selectedDevice.vendor,
                rssi: selectedDevice.rssi,
                ble: selectedDevice.ble?.advertisingHex,
                nfc: selectedDevice.nfc?.records,
                wifi: selectedDevice.wifi
                  ? {
                      ssid: selectedDevice.wifi.ssid,
                      security: selectedDevice.wifi.security,
                      channel: selectedDevice.wifi.channel,
                    }
                  : undefined,
              }
            : null,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Ошибка (${res.status})`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Потоковый ответ недоступен.');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const cleaned = line.replace(/^data:\s*/, '').trim();
          if (!cleaned || cleaned === '[DONE]') continue;
          try {
            const evt = JSON.parse(cleaned);
            if (evt.error) throw new Error(evt.error);
            if (evt.delta) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + evt.delta } : m
                )
              );
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && !parseErr.message.includes('JSON')) {
              throw parseErr;
            }
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Ошибка соединения с ИИ-агентом.';
      setErrorMsg(msg);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId && !m.content ? { ...m, content: `Ошибка: ${msg}` } : m
        )
      );
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Automated Deep Protocol Audit */}
      <section className="lg:col-span-6 bg-[#0F141F] border border-slate-800/90 rounded-xl p-4 lg:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-cyan-400" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Глубокий ИИ-анализ протокола</h2>
              <p className="text-xs text-slate-400">
                Цель: {selectedDevice ? `${selectedDevice.name} (${selectedDevice.identifier})` : pendingHex ? 'HEX-фрейм из декодера' : 'Не выбрана'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={runDeepAnalysis}
            disabled={analyzing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{analyzing ? 'Анализирую...' : 'Запустить аудит'}</span>
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="bg-rose-950/40 border border-rose-800/60 rounded-lg p-3 text-xs text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        {!report && !analyzing && (
          <div className="bg-[#080B12] border border-slate-800/80 rounded-lg p-6 text-center flex flex-col items-center gap-2">
            <p className="text-sm text-slate-300">Нажмите «Запустить аудит» для полного разбора</p>
            <p className="text-xs text-slate-500 max-w-md">
              Агент изучит GATT-профиль, NDEF-структуры или Wi-Fi RSN элементы, расшифрует неочевидные
              байты и оценит риски конфигурации.
            </p>
          </div>
        )}

        {analyzing && (
          <div className="bg-[#080B12] border border-slate-800/80 rounded-lg p-6 flex flex-col gap-2 animate-pulse">
            <div className="h-4 bg-slate-800 rounded w-1/2" />
            <div className="h-3 bg-slate-800 rounded w-full" />
            <div className="h-3 bg-slate-800 rounded w-5/6" />
          </div>
        )}

        {report && !analyzing && (
          <div className="flex flex-col gap-4">
            <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-cyan-300">{report.protocolIdentified}</span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    report.securityLevel === 'secure'
                      ? 'text-emerald-400'
                      : report.securityLevel === 'risk'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                  }`}
                >
                  {report.securityLevel === 'secure' ? (
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {report.securityLevel === 'secure'
                      ? 'Защищено'
                      : report.securityLevel === 'risk'
                      ? 'Есть риски'
                      : 'Умеренный уровень'}
                  </span>
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{report.deviceSummary}</p>
            </div>

            {report.decodedInsights.length > 0 && (
              <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3.5">
                <h3 className="text-xs font-semibold text-slate-200 mb-2">Декодированные поля</h3>
                <div className="flex flex-col gap-2">
                  {report.decodedInsights.map((item, idx) => (
                    <div key={idx} className="text-xs flex flex-col gap-0.5">
                      <span className="font-mono text-cyan-300">{item.field}</span>
                      <span className="text-slate-300">{item.meaning}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3">
                <h3 className="text-xs font-semibold text-slate-200 mb-1.5">Оценка безопасности</h3>
                <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
                  {report.securityNotes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
              <div className="bg-[#080B12] border border-slate-800 rounded-lg p-3">
                <h3 className="text-xs font-semibold text-slate-200 mb-1.5">Рекомендуемые шаги</h3>
                <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
                  {report.recommendedActions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Right: Interactive RF Engineer Chat */}
      <section className="lg:col-span-6 bg-[#0F141F] border border-slate-800/90 rounded-xl p-4 lg:p-5 flex flex-col gap-3 h-[560px]">
        <div className="pb-3 border-b border-slate-800/80 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Диалог с RF-агентом</h2>
            <p className="text-xs text-slate-400">
              Вопросы по GATT UUID, командам управления, NDEF и 802.11 фреймам
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg p-3 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-cyan-500/10 border border-cyan-500/30 text-slate-100 ml-8'
                  : 'bg-[#080B12] border border-slate-800 text-slate-200 mr-4'
              }`}
            >
              <div className="text-[11px] font-semibold mb-1 text-slate-400">
                {msg.role === 'user' ? 'Инженер' : 'РадиоСпектр Агент'}
              </div>
              {msg.content || (streaming ? 'Формирую ответ...' : '')}
            </div>
          ))}
        </div>

        <form onSubmit={handleSendMessage} className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Спросите: что означает 0x181A или как подключиться к NUS?"
            aria-label="Сообщение для ИИ-агента анализа протоколов"
            className="flex-1 px-3 py-2 text-xs bg-[#080B12] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={streaming || !chatInput.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Отправить</span>
          </button>
        </form>
      </section>
    </div>
  );
}
