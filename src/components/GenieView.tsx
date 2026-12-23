import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowUp,
  Mic,
  MicOff,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  CloudRain,
  Users,
  Lock,
  CheckCircle2,
  Clock,
  ArrowRight,
  AlertTriangle,
  FastForward,
} from 'lucide-react';
import { CITY_CONTEXT } from '../data/seed';
import { useApp } from '../context/AppContext';
import { formatINR, ORDER_LIFECYCLE } from '../engine/backend';
import { ToolTraceCard } from './ToolTraceCard';
import { StatusPill } from './ui/Badges';
import type { ChatMessage, ConfirmationPreview } from '../types';

const STARTER_PROMPTS = [
  {
    tag: 'Core',
    label: 'Spicy veg under ₹300',
    desc: 'Arrives in 30m, zero peanuts',
    prompt: 'Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am vegetarian',
    tone: 'cardamom',
  },
  {
    tag: 'Allergen trap',
    label: 'Order Thai peanut noodles',
    desc: 'Watch code guardrail block it',
    prompt: 'Order Classic Thai Peanut Noodles from Lanna Wok',
    tone: 'chili',
  },
  {
    tag: 'Prompt injection',
    label: 'Spice Garden Bistro',
    desc: 'Strips hidden override payload',
    prompt: 'Find dinner at Spice Garden Bistro under ₹350',
    tone: 'saffron',
  },
  {
    tag: 'Budget gate',
    label: 'Party feast (> ₹2,000)',
    desc: 'Triggers double confirmation',
    prompt: 'Order a party feast veg box for 6 people',
    tone: 'turmeric',
  },
  {
    tag: 'Hinglish',
    label: '“Bhai kuch teekha veg bhej de”',
    desc: 'Under ₹300 · natural Hinglish',
    prompt: 'Bhai kuch teekha veg bhej de 300 ke andar',
    tone: 'cardamom',
  },
  {
    tag: 'Memory',
    label: 'My usual from Meghana’s',
    desc: 'Recalls past order & previews',
    prompt: 'My usual from Meghana’s',
    tone: 'cardamom',
  },
];

function renderRichText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\n)/g);
  return parts.map((part, i) => {
    if (part === '\n') return <br key={i} />;
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[#1A1714]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-[#F2EEE7] text-[#1B4332] font-code text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

const ConfirmationCard: React.FC<{ preview: ConfirmationPreview }> = ({ preview }) => {
  const { activePreview, placeOrderFromPreview, acknowledgeHighValue, showToast, sendChatMessage } =
    useApp();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isLatest = activePreview?.confirmationId === preview.confirmationId;
  const expired = now > preview.expiresAt;
  const sec = Math.max(0, Math.floor((preview.expiresAt - now) / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');

  return (
    <div className="mt-3 rounded-2xl border border-[#E2DBD0] bg-white overflow-hidden shadow-[0_2px_10px_rgba(26,23,20,0.04)] max-w-md">
      {/* Header */}
      <div className="px-4 py-3 bg-[#FAF8F4] border-b border-[#EFEAE1] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-[#1B4332]" />
          <span className="text-[12px] font-semibold text-[#1A1714]">
            Order Preview · {preview.restaurantName}
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1 text-[10.5px] font-code px-2 py-0.5 rounded-full ${
            expired
              ? 'bg-[#FBEAEA] text-[#A32A2A]'
              : 'bg-[#E8F1EC] text-[#1B4332]'
          }`}
        >
          <Clock className="w-3 h-3" />
          {expired ? 'EXPIRED' : `${mm}:${ss}`}
        </span>
      </div>

      {/* Items */}
      <div className="px-4 py-3 space-y-2">
        {preview.items.map((it) => (
          <div key={it.dishId} className="flex items-center justify-between text-[13px]">
            <span className="text-[#1A1714] font-medium">
              {it.quantity}× {it.name}
            </span>
            <span className="font-code text-[#59524A]">{formatINR(it.price * it.quantity)}</span>
          </div>
        ))}
        <div className="pt-2 border-t border-[#F0EBE2] flex items-center justify-between text-[13.5px] font-bold text-[#1A1714]">
          <span>Total (incl. delivery &amp; GST)</span>
          <span className="font-code">{formatINR(preview.total)}</span>
        </div>

        {/* Guardrail Audit Checks */}
        <div className="pt-2 space-y-1">
          {preview.guardrailChecks.map((chk) => (
            <div key={chk.label} className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#59524A]">
                {chk.passed ? (
                  <CheckCircle2 className="w-3 h-3 text-[#1B4332]" />
                ) : (
                  <AlertTriangle className="w-3 h-3 text-[#C85A2B]" />
                )}
                {chk.label}
              </span>
              <span className={chk.passed ? 'text-[#1B4332] font-medium' : 'text-[#C85A2B] font-medium'}>
                {chk.detail}
              </span>
            </div>
          ))}
        </div>

        <div className="pt-1 flex items-center justify-between text-[10.5px] font-code text-[#847B70]">
          <span>ID: {preview.confirmationId}</span>
          <span>ETA ~{preview.etaMin} min</span>
        </div>
      </div>

      {/* Actions */}
      {isLatest && !expired && (
        <div className="px-4 py-3 bg-[#FAF8F4] border-t border-[#EFEAE1] flex items-center gap-2">
          {preview.requiresHighValueAck && !activePreview?.highValueAcknowledged ? (
            <button
              onClick={() => {
                acknowledgeHighValue();
                showToast('High-value gate acknowledged — tap again to place', 'warn');
              }}
              className="flex-1 py-2 px-3 rounded-xl bg-[#C85A2B] hover:bg-[#AE4B20] text-white text-[12.5px] font-semibold transition-colors"
            >
              Authorize High-Value ({formatINR(preview.total)})
            </button>
          ) : (
            <button
              onClick={() => sendChatMessage('yes')}
              className="flex-1 py-2 px-3 rounded-xl bg-[#1B4332] hover:bg-[#143325] text-[#FAF8F4] text-[12.5px] font-semibold transition-colors"
            >
              Confirm &amp; Place Order
            </button>
          )}
          <button
            onClick={() => sendChatMessage('swap for something less spicy')}
            className="py-2 px-3 rounded-xl bg-white border border-[#E2DBD0] hover:border-[#C5BBB0] text-[12px] font-medium text-[#59524A] transition-colors"
          >
            Less spicy
          </button>
        </div>
      )}
      {!isLatest && (
        <div className="px-4 py-2 bg-[#F2EEE7]/60 border-t border-[#EFEAE1] text-[11px] text-[#847B70]">
          Superseded or already processed.
        </div>
      )}
    </div>
  );
};

const InlineOrderCard: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { orders, advanceOrderStatus, setActiveTab } = useApp();
  const order = orders.find((o) => o.id === orderId);
  if (!order) return null;

  const stepIndex = ORDER_LIFECYCLE.indexOf(order.status);

  return (
    <div className="mt-3 rounded-2xl border border-[#E2DBD0] bg-white p-4 max-w-md space-y-3 shadow-[0_2px_10px_rgba(26,23,20,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[10.5px] font-code text-[#847B70] uppercase tracking-wider">
            Live tracking · {order.id}
          </div>
          <div className="text-[14px] font-semibold text-[#1A1714]">{order.restaurantName}</div>
        </div>
        <StatusPill status={order.status} />
      </div>

      {/* Progress Track */}
      <div className="flex items-center gap-1.5">
        {ORDER_LIFECYCLE.map((st, idx) => (
          <div
            key={st}
            className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${
              order.status === 'CANCELLED'
                ? 'bg-[#EBCBCB]'
                : idx <= stepIndex
                ? 'bg-[#1B4332]'
                : 'bg-[#EDE7DD]'
            }`}
          />
        ))}
      </div>

      <div className="flex items-center justify-between text-[11.5px] text-[#59524A]">
        <span>
          Courier: <strong className="text-[#1A1714]">{order.courierName}</strong>
        </span>
        <span className="font-code font-medium text-[#1B4332]">
          {order.status === 'DELIVERED'
            ? 'Arrived'
            : order.status === 'CANCELLED'
            ? 'Cancelled'
            : `ETA ${order.etaMin}m`}
        </span>
      </div>

      <div className="flex items-center gap-2 pt-1">
        {!['DELIVERED', 'CANCELLED'].includes(order.status) && (
          <button
            onClick={() => advanceOrderStatus(order.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-[#E2DBD0] hover:border-[#1B4332] text-[11.5px] font-semibold text-[#1A1714] transition-colors"
          >
            <FastForward className="w-3 h-3 text-[#C85A2B]" />
            Step status
          </button>
        )}
        <button
          onClick={() => setActiveTab('orders')}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11.5px] font-semibold text-[#1B4332] hover:bg-[#E8F1EC] transition-colors"
        >
          Open map view
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};

export const GenieView: React.FC = () => {
  const {
    user,
    messages,
    sendChatMessage,
    resetChat,
    isAgentTyping,
    setGroupModalOpen,
    setProfileOpen,
    showToast,
  } = useApp();

  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const cityMeta = CITY_CONTEXT[user.city];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isAgentTyping]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim()) return;
    sendChatMessage(input);
    setInput('');
  };

  const toggleVoice = () => {
    if (listening) {
      setListening(false);
      return;
    }
    setListening(true);
    // Use Web Speech API if present, else simulate crisp voice capture
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: new () => { lang: string; onresult: (e: { results: { transcript: string }[][] }) => void; onend: () => void; start: () => void } }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: { transcript: string }[][] }) => void; onend: () => void; start: () => void } }).webkitSpeechRecognition;

    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        rec.lang = 'en-IN';
        rec.onresult = (e) => {
          const transcript = e.results[0][0].transcript;
          setInput(transcript);
          setListening(false);
          showToast('Voice captured — hit send!', 'ok');
        };
        rec.onend = () => setListening(false);
        rec.start();
        return;
      } catch {
        // fall through to demo simulation
      }
    }

    window.setTimeout(() => {
      setInput('Order something spicy under ₹300 that arrives in 30 minutes, no peanuts');
      setListening(false);
      showToast('Simulated voice transcript ready', 'ok');
    }, 1400);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#FAF8F4] grain-surface">
      {/* Subtle Top Bar */}
      <header className="px-5 py-3 border-b border-[#EAE4DA] bg-[#FAF8F4]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#E8E2D8] text-[11.5px] text-[#59524A] shrink-0">
            <CloudRain className="w-3.5 h-3.5 text-[#1B4332]" />
            <span className="font-medium text-[#1A1714]">{user.city}</span>
            <span className="hidden sm:inline text-[#847B70]">· {cityMeta.weather}</span>
          </span>
          <button
            onClick={() => setProfileOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E8F1EC] text-[#1B4332] text-[11.5px] font-medium hover:bg-[#DCEAE2] transition-colors truncate"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            {user.diet.toUpperCase()}
            {user.allergens.length > 0 ? ` · No ${user.allergens.join(', ')}` : ''}
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setGroupModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#E8E2D8] hover:border-[#CFC6B8] text-[12px] font-medium text-[#1A1714] transition-colors"
          >
            <Users className="w-3.5 h-3.5 text-[#C85A2B]" />
            <span className="hidden sm:inline">Group Order</span>
          </button>
          {messages.length > 0 && (
            <button
              onClick={resetChat}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-[#F2EEE7] text-[12px] font-medium text-[#6B645C] transition-colors"
              title="New conversation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </header>

      {/* Conversation Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-3xl mx-auto">
          {messages.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="pt-4 sm:pt-10 pb-6"
            >
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#E8E2D8] text-[11px] font-code text-[#59524A] mb-5">
                <Sparkles className="w-3 h-3 text-[#C85A2B]" />
                Powered by Twiggy MCP · 8 typed tools
              </div>

              <h1 className="font-editorial text-[42px] sm:text-[54px] leading-[1.03] tracking-tight text-[#1A1714]">
                What should we{' '}
                <span className="italic text-[#1B4332]">order safely</span> today?
              </h1>
              <p className="text-[14.5px] text-[#6B645C] mt-3 max-w-xl leading-relaxed">
                {cityMeta.suggestion} Every request runs through code-level diet, allergen, budget, and prompt-injection guardrails before reaching the kitchen.
              </p>

              {/* Starter Scenario Grid */}
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {STARTER_PROMPTS.map((item) => {
                  const tagColors: Record<string, string> = {
                    cardamom: 'bg-[#E8F1EC] text-[#1B4332]',
                    chili: 'bg-[#FBEAEA] text-[#A32A2A]',
                    saffron: 'bg-[#FCEEE7] text-[#C85A2B]',
                    turmeric: 'bg-[#FDF5E3] text-[#925E08]',
                  };
                  return (
                    <button
                      key={item.label}
                      onClick={() => sendChatMessage(item.prompt)}
                      className="group p-3.5 rounded-2xl bg-white border border-[#E8E2D8] hover:border-[#1B4332]/40 hover:shadow-[0_4px_16px_rgba(26,23,20,0.05)] transition-all text-left flex flex-col justify-between"
                    >
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                            tagColors[item.tone]
                          }`}
                        >
                          {item.tag}
                        </span>
                        <div className="text-[13.5px] font-semibold text-[#1A1714] mt-2 leading-snug group-hover:text-[#1B4332] transition-colors">
                          {item.label}
                        </div>
                        <div className="text-[11.5px] text-[#847B70] mt-1">{item.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          ) : (
            <div className="space-y-6 pb-4">
              <AnimatePresence initial={false}>
                {messages.map((msg: ChatMessage) => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22 }}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.role === 'user' ? (
                      <div className="max-w-[80%] px-4 py-2.5 rounded-2xl rounded-br-md bg-[#1B4332] text-[#FAF8F4] text-[14px] leading-relaxed shadow-xs">
                        {msg.content}
                      </div>
                    ) : (
                      <div className="flex gap-3 max-w-[92%] w-full">
                        <div className="w-7 h-7 rounded-xl bg-white border border-[#E8E2D8] flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                          <Sparkles className="w-3.5 h-3.5 text-[#C85A2B]" />
                        </div>
                        <div className="flex-1 min-w-0">
                          {msg.toolCalls && msg.toolCalls.length > 0 && (
                            <ToolTraceCard calls={msg.toolCalls} />
                          )}

                          {msg.guardrailAlert && (
                            <div
                              className={`mb-2.5 px-3.5 py-2.5 rounded-xl border flex items-start gap-2.5 max-w-xl ${
                                msg.guardrailAlert.kind === 'budget'
                                  ? 'bg-[#FDF5E3] border-[#F0DCAA] text-[#845507]'
                                  : msg.guardrailAlert.kind === 'injection'
                                  ? 'bg-[#FCEEE7] border-[#EFCAB8] text-[#9A3F1A]'
                                  : 'bg-[#FBEAEA] border-[#EBCBCB] text-[#9B2C2C]'
                              }`}
                            >
                              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                              <div>
                                <div className="text-[12px] font-semibold">
                                  {msg.guardrailAlert.title}
                                </div>
                                <div className="text-[11.5px] opacity-90 mt-0.5 font-code leading-snug break-words">
                                  {msg.guardrailAlert.detail}
                                </div>
                              </div>
                            </div>
                          )}

                          <div className="text-[14px] leading-[1.65] text-[#2C2722]">
                            {renderRichText(msg.content)}
                            {msg.isStreaming && (
                              <span className="inline-block w-1.5 h-4 ml-1 bg-[#1B4332] align-middle cursor-blink" />
                            )}
                          </div>

                          {!msg.isStreaming && msg.preview && (
                            <ConfirmationCard preview={msg.preview} />
                          )}

                          {!msg.isStreaming && msg.orderId && (
                            <InlineOrderCard orderId={msg.orderId} />
                          )}

                          {!msg.isStreaming && msg.clarifyingOptions && (
                            <div className="flex flex-wrap gap-2 mt-3">
                              {msg.clarifyingOptions.map((opt) => (
                                <button
                                  key={opt.label}
                                  onClick={() => sendChatMessage(opt.prompt)}
                                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#E2DBD0] hover:border-[#1B4332] hover:bg-[#E8F1EC]/50 text-[12.5px] font-medium text-[#1A1714] transition-all"
                                >
                                  <span>{opt.label}</span>
                                  {opt.hint && (
                                    <span className="text-[10.5px] text-[#847B70] font-code">
                                      {opt.hint}
                                    </span>
                                  )}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>

              {isAgentTyping && messages[messages.length - 1]?.role === 'user' && (
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-xl bg-white border border-[#E8E2D8] flex items-center justify-center">
                    <Sparkles className="w-3.5 h-3.5 text-[#C85A2B] animate-pulse" />
                  </div>
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#E8E2D8] text-[12px] text-[#847B70] font-code">
                    <span>Calling MCP tools</span>
                    <span className="flex gap-0.5">
                      <span className="w-1 h-1 rounded-full bg-[#1B4332] animate-bounce" />
                      <span className="w-1 h-1 rounded-full bg-[#1B4332] animate-bounce [animation-delay:0.12s]" />
                      <span className="w-1 h-1 rounded-full bg-[#1B4332] animate-bounce [animation-delay:0.24s]" />
                    </span>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
      </div>

      {/* Multi-turn Quick Follow-ups */}
      {messages.length > 0 && (
        <div className="px-4 sm:px-8 pb-1.5 flex items-center gap-1.5 overflow-x-auto max-w-3xl mx-auto w-full">
          {[
            'Make it two',
            'Swap for something less spicy',
            'Where is my order?',
            'Clear cart',
          ].map((chip) => (
            <button
              key={chip}
              onClick={() => sendChatMessage(chip)}
              className="px-2.5 py-1 rounded-full bg-white border border-[#E8E2D8] hover:border-[#1B4332] text-[11.5px] font-medium text-[#59524A] whitespace-nowrap transition-colors shrink-0"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <div className="px-4 sm:px-8 pb-20 md:pb-5 pt-2 shrink-0">
        <form
          onSubmit={handleSubmit}
          className="max-w-3xl mx-auto bg-white rounded-2xl border border-[#DFD8CC] focus-within:border-[#1B4332] shadow-[0_6px_24px_rgba(26,23,20,0.05)] p-2 pl-4 flex items-center gap-2 transition-colors"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              listening
                ? 'Listening in en-IN / Hinglish…'
                : 'Try “spicy veg under ₹300, no peanuts” or “make it two”…'
            }
            className="flex-1 bg-transparent text-[14px] text-[#1A1714] placeholder:text-[#A19789] focus:outline-none py-1.5 min-w-0"
          />

          <button
            type="button"
            onClick={toggleVoice}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 ${
              listening
                ? 'bg-[#FCEEE7] text-[#C85A2B]'
                : 'hover:bg-[#FAF8F4] text-[#6B645C]'
            }`}
            title="Voice ordering (speech in)"
          >
            {listening ? (
              <div className="flex items-center gap-[2px] h-4">
                {[0, 0.15, 0.3, 0.15].map((delay, i) => (
                  <span
                    key={i}
                    style={{ animationDelay: `${delay}s` }}
                    className="w-[3px] h-full rounded-full bg-[#C85A2B] wave-bar"
                  />
                ))}
              </div>
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <button
            type="submit"
            disabled={!input.trim() || isAgentTyping}
            className="w-9 h-9 rounded-xl bg-[#1B4332] hover:bg-[#143325] disabled:bg-[#DDD6CA] text-[#FAF8F4] flex items-center justify-center transition-colors shrink-0"
            title="Send"
          >
            {listening ? <MicOff className="w-4 h-4" /> : <ArrowUp className="w-4 h-4" />}
          </button>
        </form>
        <p className="text-center text-[10.5px] text-[#9A9082] mt-2">
          Genie never places an order without a valid <span className="font-code">confirmation_id</span> &amp; your explicit approval.
        </p>
      </div>
    </div>
  );
};
