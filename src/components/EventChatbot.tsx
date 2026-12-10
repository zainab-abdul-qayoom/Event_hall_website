import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Database,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';

export interface ToolTraceEntry {
  toolName: string;
  args: Record<string, unknown>;
  summary: string;
}

interface UiChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  toolTraces?: ToolTraceEntry[];
  mutatedData?: boolean;
  timestamp: string;
  error?: boolean;
}

interface EventChatbotProps {
  mode: 'customer' | 'staff';
  variant?: 'panel' | 'drawer';
  open?: boolean;
  onClose?: () => void;
  onDataMutated?: () => void;
  userEmail?: string;
  userRole?: string;
}

const CUSTOMER_PROMPTS = [
  'Summarize my active reservations, holds, balances, and pending checklist tasks.',
  'Quote The Grand Limestone Ballroom with Grand Estate Wedding + floral add-on for 9 hours.',
  'Check if East Limestone Hall is available 3 weeks from today from 17:00 to 22:30 for 130 guests.',
  'Add a 18:45 cue "Champagne Tower & Welcome Toast" in the Marble Foyer on my gala timeline.',
];

const STAFF_PROMPTS = [
  'Give me an executive briefing: settled revenue, collectible balances, expiring holds, and pending change requests.',
  'Search for all unassigned new inquiries and pending tours so I can triage today’s queue.',
  'Simulate a quote for Grand Ballroom + Philanthropic Black-Tie + pin-spotting for 260 guests with a $1,000 manager courtesy credit.',
  'Inspect East Limestone Hall & Grand Ballroom shared-wing conflicts over the next 35 days.',
];

function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-[#F4EFE6]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }

        const isBullet = /^[-*•]\s+/.test(line.trim());
        const isNumbered = /^\d+\.\s+/.test(line.trim());
        const isHeading = /^#{1,3}\s+/.test(line.trim());

        const cleanContent = isHeading
          ? line.trim().replace(/^#{1,3}\s+/, '')
          : isBullet
            ? line.trim().replace(/^[-*•]\s+/, '')
            : line;

        const parts = cleanContent.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        const rendered = parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="font-semibold text-[#D4B475]">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <code
                key={pIdx}
                className="font-mono text-[11px] bg-[#0B0D12] border border-white/10 px-1.5 py-0.5 rounded text-[#F4EFE6]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <span key={pIdx}>{part}</span>;
        });

        if (isHeading) {
          return (
            <p key={idx} className="font-display text-base font-medium text-[#D4B475] pt-1">
              {rendered}
            </p>
          );
        }

        if (isBullet || isNumbered) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-[#D4B475] font-mono text-xs mt-0.5 shrink-0">
                {isBullet ? '—' : line.trim().match(/^\d+\./)?.[0]}
              </span>
              <span className="flex-1">
                {isNumbered ? cleanContent.replace(/^\d+\.\s+/, '') : rendered}
              </span>
            </div>
          );
        }

        return <p key={idx}>{rendered}</p>;
      })}
    </div>
  );
}

export function EventChatbot({
  mode,
  variant = 'panel',
  open = true,
  onClose,
  onDataMutated,
  userEmail,
  userRole,
}: EventChatbotProps) {
  const [messages, setMessages] = useState<UiChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'model',
      text:
        mode === 'staff'
          ? `Welcome to the **EventHall Operations Copilot**. Connected directly to live PostgreSQL allocations, revenue ledgers, hold timers, and inquiry queues${userRole ? ` (${userRole} access)` : ''}. Ask for a daily briefing, run conflict inspections, simulate manager discounts, or triage inquiries.`
          : `Welcome to the **EventHall Private Concierge**. I have live access to your quotes, 48-hour hold timers, Run-of-Show schedule, and real-time hall availability across all 5 architectural spaces. How may I assist with your celebration?`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [thinkingDepth, setThinkingDepth] = useState<'standard' | 'deep'>('standard');
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  if (variant === 'drawer' && !open) {
    return null;
  }

  const quickPrompts = mode === 'staff' ? STAFF_PROMPTS : CUSTOMER_PROMPTS;

  async function sendMessage(textToSend?: string) {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || sending) return;

    const userMsg: UiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historyForApi = messages
      .filter((m) => m.id !== 'welcome' && !m.error)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setSending(true);

    try {
      const res = await authFetch('/api/v1/chatbot', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          message: trimmed,
          history: historyForApi,
          thinkingDepth,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'model',
            text: data.error || 'Unable to process assistant request right now.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            error: true,
          },
        ]);
      } else {
        const aiMsg: UiChatMessage = {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply,
          toolTraces: data.toolTraces ?? [],
          mutatedData: Boolean(data.mutatedData),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, aiMsg]);
        if (data.mutatedData && onDataMutated) {
          onDataMutated();
        }
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text: err instanceof Error ? err.message : 'Network error reaching EventHall AI service.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleClear() {
    setMessages((prev) => prev.slice(0, 1));
  }

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard restriction
    }
  }

  const chatShell = (
    <div className="flex flex-col h-full bg-[#121620] border border-white/10 rounded-xl overflow-hidden">
      {/* Top Header */}
      <div className="px-5 py-4 border-b border-white/10 bg-[#0E121A] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#D4B475]/15 border border-[#D4B475]/40 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#D4B475]" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-medium text-[#F4EFE6] truncate">
              {mode === 'staff' ? 'Operations Intelligence Copilot' : 'Private Event Concierge'}
            </h3>
            <p className="text-[11px] font-mono text-[#A6A095] truncate">
              {mode === 'staff' ? 'Live Pipeline · Conflict Engine · Audit Actions' : 'Live Availability · Server Quotes · Run-of-Show'}
              {userEmail ? ` · ${userEmail}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex border border-white/15 rounded-lg overflow-hidden bg-[#0B0D12] text-[11px]">
            <button
              type="button"
              onClick={() => setThinkingDepth('standard')}
              className={`px-2.5 py-1.5 font-medium transition-colors ${
                thinkingDepth === 'standard' ? 'bg-[#D4B475] text-[#0B0D12] font-semibold' : 'text-[#A6A095] hover:text-[#F4EFE6]'
              }`}
            >
              Fast
            </button>
            <button
              type="button"
              onClick={() => setThinkingDepth('deep')}
              className={`px-2.5 py-1.5 font-medium transition-colors ${
                thinkingDepth === 'deep' ? 'bg-[#D4B475] text-[#0B0D12] font-semibold' : 'text-[#A6A095] hover:text-[#F4EFE6]'
              }`}
            >
              Deep Analysis
            </button>
          </div>

          <button
            type="button"
            onClick={handleClear}
            title="Reset conversation"
            aria-label="Reset conversation"
            className="p-2 rounded-lg border border-white/10 text-[#A6A095] hover:text-[#F4EFE6] hover:bg-[#171C28]"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          {variant === 'drawer' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assistant drawer"
              className="p-2 rounded-lg border border-white/10 text-[#A6A095] hover:text-[#F4EFE6] hover:bg-[#171C28]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Suggestions Strip */}
      <div className="px-5 py-3 border-b border-white/10 bg-[#0E121A]/60">
        <p className="text-[11px] font-medium text-[#A6A095] mb-2">Suggested Inquiries & Actions</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(prompt)}
              className="text-left rounded-lg border border-white/10 bg-[#121620] hover:border-[#D4B475]/50 hover:bg-[#171C28] px-3 py-2 text-[11px] text-[#E6E0D6] transition-colors line-clamp-2 disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 min-h-[340px] max-h-[540px]">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const hasTraces = (msg.toolTraces?.length ?? 0) > 0;
          const traceOpen = Boolean(expandedTraces[msg.id]);

          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[92%] sm:max-w-[85%] rounded-xl px-4 py-3.5 space-y-2.5 ${
                  isUser
                    ? 'bg-[#D4B475] text-[#0B0D12]'
                    : msg.error
                      ? 'bg-rose-500/10 border border-rose-500/35 text-rose-200'
                      : 'bg-[#0E121A] border border-white/10 text-[#F4EFE6]'
                }`}
              >
                <div className="flex items-center justify-between gap-4 text-[10px] font-mono opacity-80">
                  <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider">
                    {!isUser && <Bot className="w-3 h-3 text-[#D4B475]" />}
                    {isUser ? 'You' : mode === 'staff' ? 'Operations Copilot' : 'EventHall Concierge'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span>{msg.timestamp}</span>
                    {!isUser && !msg.error && (
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.text)}
                        aria-label="Copy message"
                        className="hover:text-[#D4B475]"
                      >
                        {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                </div>

                {isUser ? (
                  <p className="text-[13px] font-medium leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                ) : (
                  <FormattedText text={msg.text} />
                )}

                {msg.mutatedData && (
                  <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300 flex items-center gap-1.5">
                    <RefreshCw className="w-3 h-3" />
                    <span>Database updated — dashboard view synchronized.</span>
                  </div>
                )}

                {hasTraces && (
                  <div className="pt-1 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                      }
                      className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#A6A095] hover:text-[#D4B475]"
                    >
                      <Database className="w-3 h-3 text-[#D4B475]" />
                      <span>
                        {msg.toolTraces!.length} Live Tool Call{msg.toolTraces!.length > 1 ? 's' : ''} Executed
                      </span>
                      {traceOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>

                    {traceOpen && (
                      <div className="mt-2 space-y-1.5">
                        {msg.toolTraces!.map((t, i) => (
                          <div
                            key={`${msg.id}-tr-${i}`}
                            className="rounded border border-white/10 bg-[#0B0D12] px-2.5 py-2 text-[11px] font-mono"
                          >
                            <p className="text-[#D4B475] font-medium">
                              {t.toolName}({Object.keys(t.args).length > 0 ? JSON.stringify(t.args) : ''})
                            </p>
                            <p className="text-[#A6A095] mt-0.5">{t.summary}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-xl bg-[#0E121A] border border-white/10 px-4 py-3 text-xs text-[#A6A095] flex items-center gap-2.5">
              <RefreshCw className="w-3.5 h-3.5 text-[#D4B475] animate-spin" />
              <span>
                {thinkingDepth === 'deep'
                  ? 'Running deep operational synthesis & tool queries...'
                  : 'Consulting EventHall booking engine & records...'}
              </span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="p-4 border-t border-white/10 bg-[#0E121A]"
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder={
              mode === 'staff'
                ? 'Ask Copilot to inspect conflicts, triage leads, or summarize holds & revenue...'
                : 'Ask Concierge for pricing, availability, Run-of-Show timelines, or checklist updates...'
            }
            className="flex-1 resize-none rounded-lg border border-white/15 bg-[#0B0D12] px-3.5 py-2.5 text-sm text-[#F4EFE6] placeholder:text-[#6B665D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="h-11 px-4 rounded-lg bg-[#D4B475] text-[#0B0D12] font-semibold text-xs inline-flex items-center gap-1.5 hover:bg-[#E2C68D] disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </div>
      </form>
    </div>
  );

  if (variant === 'drawer') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'staff' ? 'Operations Intelligence Copilot' : 'Private Event Concierge'}
        className="fixed inset-0 z-50 flex justify-end bg-[#07090D]/75 backdrop-blur-xs"
      >
        <div className="w-full max-w-xl h-full p-3 sm:p-5">
          {chatShell}
        </div>
      </div>
    );
  }

  return chatShell;
}
