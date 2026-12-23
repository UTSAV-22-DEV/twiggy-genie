import React, { useEffect, useState } from 'react';
import {
  ShoppingBag,
  ShieldCheck,
  Minus,
  Plus,
  Trash2,
  Users,
  Clock,
  Lock,
  Terminal,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeOrderTotal, formatINR, HIGH_VALUE_THRESHOLD } from '../engine/backend';
import { DietDot, SpiceMeter } from './ui/Badges';

export const CartPanel: React.FC = () => {
  const {
    user,
    setProfileOpen,
    cart,
    updateCartQty,
    removeFromCart,
    clearCart,
    activePreview,
    triggerPreviewOrder,
    placeOrderFromPreview,
    acknowledgeHighValue,
    mcpLog,
    setGroupModalOpen,
    showToast,
  } = useApp();

  const [panelTab, setPanelTab] = useState<'cart' | 'mcp'>('cart');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const totals = computeOrderTotal(cart);
  const budgetPct = Math.min(100, Math.round((totals.total / Math.max(user.defaultBudget, 1)) * 100));
  const isOverBudget = totals.total > user.defaultBudget && totals.total > 0;
  const isHighValue = totals.total > HIGH_VALUE_THRESHOLD;

  const remainingSec = activePreview
    ? Math.max(0, Math.floor((activePreview.expiresAt - now) / 1000))
    : 0;
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');

  return (
    <aside className="hidden lg:flex flex-col w-[332px] shrink-0 bg-white border-l border-[#E8E2D8] h-full">
      {/* Safety Shield Header */}
      <div className="px-4 pt-4 pb-3 border-b border-[#EFEAE1]">
        <button
          onClick={() => setProfileOpen(true)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#E8E2D8] hover:border-[#CFC6B8] transition-colors group"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#1B4332] shrink-0" />
            <div className="text-left min-w-0">
              <div className="text-[11px] font-semibold text-[#1B4332] uppercase tracking-wider">
                Safety Shield
              </div>
              <div className="text-[11.5px] text-[#59524A] truncate">
                {user.diet.toUpperCase()}
                {user.allergens.length > 0
                  ? ` · No ${user.allergens.map((a) => a.replace('_', ' ')).join(', ')}`
                  : ''}
                {` · ≤ ₹${user.defaultBudget}`}
              </div>
            </div>
          </div>
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#847B70] group-hover:text-[#1A1714] shrink-0" />
        </button>

        {/* Sub-tabs */}
        <div className="flex items-center gap-1 mt-3 p-1 bg-[#F2EEE7] rounded-xl">
          <button
            onClick={() => setPanelTab('cart')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[12px] font-semibold transition-all ${
              panelTab === 'cart'
                ? 'bg-white text-[#1A1714] shadow-xs'
                : 'text-[#6B645C] hover:text-[#1A1714]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Live Cart
            {cart.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#1B4332] text-white text-[10px] font-code">
                {cart.reduce((s, i) => s + i.quantity, 0)}
              </span>
            )}
          </button>
          <button
            onClick={() => setPanelTab('mcp')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[12px] font-semibold transition-all ${
              panelTab === 'mcp'
                ? 'bg-white text-[#1A1714] shadow-xs'
                : 'text-[#6B645C] hover:text-[#1A1714]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            MCP Trace
            <span className="text-[10px] font-code text-[#847B70]">{mcpLog.length}</span>
          </button>
        </div>
      </div>

      {/* Tab Body */}
      {panelTab === 'cart' ? (
        <div className="flex-1 flex flex-col min-h-0">
          {cart.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F4] border border-[#E8E2D8] flex items-center justify-center mb-3">
                <ShoppingBag className="w-5 h-5 text-[#A79E91]" />
              </div>
              <p className="text-[13.5px] font-semibold text-[#1A1714]">Your cart is calm &amp; empty</p>
              <p className="text-[12px] text-[#847B70] mt-1 leading-relaxed">
                Ask Genie for a craving, or browse kitchens in Explore. Every item is vetted against your diet &amp; allergens.
              </p>
              <button
                onClick={() => setGroupModalOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium border border-[#E8E2D8] bg-[#FAF8F4] hover:bg-[#F2EEE7] text-[#1A1714] transition-colors"
              >
                <Users className="w-3.5 h-3.5 text-[#1B4332]" />
                Start group order
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[10.5px] font-code uppercase tracking-wider text-[#847B70]">
                      Kitchen
                    </div>
                    <div className="text-[13.5px] font-semibold text-[#1A1714]">
                      {cart[0].restaurantName}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setGroupModalOpen(true)}
                      className="p-1.5 rounded-lg border border-[#E8E2D8] hover:bg-[#FAF8F4] text-[#59524A]"
                      title="Share group order link"
                    >
                      <Users className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={clearCart}
                      className="p-1.5 rounded-lg border border-[#E8E2D8] hover:bg-[#FBEAEA] hover:text-[#A32A2A] hover:border-[#EBCBCB] text-[#59524A] transition-colors"
                      title="Clear cart"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Items */}
                <div className="space-y-2">
                  {cart.map((item) => (
                    <div
                      key={`${item.dishId}-${item.addedBy || 'self'}`}
                      className="p-3 rounded-xl bg-[#FAF8F4] border border-[#ECE6DC] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <div className="mt-1">
                            <DietDot diet={item.diet} jainFriendly={item.jainFriendly} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[#1A1714] leading-snug">
                              {item.name}
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <SpiceMeter level={item.spiceLevel} compact />
                              {item.addedBy && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[#FCEEE7] text-[#C85A2B]">
                                  by {item.addedBy}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="text-[13px] font-semibold font-code text-[#1A1714] shrink-0">
                          {formatINR(item.price * item.quantity)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] text-[#1B4332] flex items-center gap-1 font-medium">
                          <ShieldCheck className="w-3 h-3" />
                          Verified safe
                        </span>
                        <div className="inline-flex items-center gap-1 bg-white border border-[#E8E2D8] rounded-lg px-1 py-0.5">
                          <button
                            onClick={() =>
                              item.quantity === 1
                                ? removeFromCart(item.dishId)
                                : updateCartQty(item.dishId, item.quantity - 1)
                            }
                            className="p-1 hover:bg-[#F2EEE7] rounded text-[#59524A]"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center text-[12px] font-code font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateCartQty(item.dishId, item.quantity + 1)}
                            className="p-1 hover:bg-[#F2EEE7] rounded text-[#59524A]"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Budget Progress Bar */}
                <div className="p-3 rounded-xl border border-[#ECE6DC] bg-white space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#59524A]">Default budget</span>
                    <span
                      className={`font-code font-semibold ${
                        isHighValue
                          ? 'text-[#A32A2A]'
                          : isOverBudget
                          ? 'text-[#B47B15]'
                          : 'text-[#1B4332]'
                      }`}
                    >
                      {formatINR(totals.total)} / {formatINR(user.defaultBudget)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F2EEE7] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isHighValue
                          ? 'bg-[#A32A2A]'
                          : isOverBudget
                          ? 'bg-[#B47B15]'
                          : 'bg-[#1B4332]'
                      }`}
                      style={{ width: `${budgetPct}%` }}
                    />
                  </div>
                  {isHighValue && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#A32A2A] pt-1 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Above ₹2,000 — double confirm required
                    </div>
                  )}
                </div>

                {/* Confirmation Token Status */}
                {activePreview && (
                  <div className="p-3 rounded-xl bg-[#E8F1EC]/70 border border-[#C6DDD0] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1B4332]">
                        <Lock className="w-3 h-3" />
                        confirmation_id
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-code text-[#1B4332]">
                        <Clock className="w-3 h-3" />
                        {mm}:{ss}
                      </span>
                    </div>
                    <div className="font-code text-[12px] text-[#1A1714] bg-white px-2 py-1 rounded border border-[#D4E3DA]">
                      {activePreview.confirmationId}
                    </div>
                  </div>
                )}
              </div>

              {/* Totals & CTA */}
              <div className="p-4 border-t border-[#EFEAE1] bg-[#FAF8F4]/60 space-y-3">
                <div className="space-y-1 text-[12px]">
                  <div className="flex justify-between text-[#59524A]">
                    <span>Subtotal</span>
                    <span className="font-code">{formatINR(totals.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-[#59524A]">
                    <span>Delivery fee</span>
                    <span className="font-code">
                      {totals.deliveryFee === 0 ? (
                        <span className="text-[#1B4332]">FREE</span>
                      ) : (
                        formatINR(totals.deliveryFee)
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#59524A]">
                    <span>GST (5%)</span>
                    <span className="font-code">{formatINR(totals.gst)}</span>
                  </div>
                  <div className="flex justify-between text-[13.5px] font-bold text-[#1A1714] pt-1.5 border-t border-[#E8E2D8]">
                    <span>Landed total</span>
                    <span className="font-code">{formatINR(totals.total)}</span>
                  </div>
                </div>

                {!activePreview ? (
                  <button
                    onClick={() => {
                      const p = triggerPreviewOrder();
                      if (p) showToast(`Preview locked · ${p.confirmationId}`, 'ok');
                    }}
                    className="w-full py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#143325] text-[#FAF8F4] text-[13px] font-semibold transition-colors shadow-xs"
                  >
                    Preview Order (MCP)
                  </button>
                ) : activePreview.requiresHighValueAck && !activePreview.highValueAcknowledged ? (
                  <button
                    onClick={acknowledgeHighValue}
                    className="w-full py-2.5 rounded-xl bg-[#C85A2B] hover:bg-[#AD4B21] text-white text-[13px] font-semibold transition-colors"
                  >
                    Authorize {formatINR(activePreview.total)} Order
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      const res = placeOrderFromPreview(activePreview.confirmationId);
                      if (!res.ok) showToast(res.error || 'Could not place order', 'err');
                    }}
                    className="w-full py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#143325] text-[#FAF8F4] text-[13px] font-semibold transition-colors shadow-xs"
                  >
                    Confirm &amp; Place · {formatINR(activePreview.total)}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
          <div className="px-2 pb-1 text-[11px] text-[#847B70] flex items-center justify-between">
            <span>Streamable HTTP · /mcp</span>
            <span className="inline-flex items-center gap-1 text-[#1B4332] font-code">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1B4332] animate-pulse" />
              live
            </span>
          </div>
          {mcpLog.map((entry) => (
            <div
              key={entry.id}
              className={`p-2.5 rounded-xl border text-[11px] font-code space-y-1 ${
                entry.status === 'blocked'
                  ? 'bg-[#FBEAEA]/60 border-[#EBCBCB]'
                  : 'bg-[#FAF8F4] border-[#ECE6DC]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#1A1714]">{entry.tool}</span>
                <span
                  className={
                    entry.status === 'blocked' ? 'text-[#A32A2A] font-semibold' : 'text-[#847B70]'
                  }
                >
                  {entry.status === 'blocked' ? 'BLOCKED' : `${entry.latencyMs}ms`}
                </span>
              </div>
              {entry.guardrailReason && (
                <div className="text-[10.5px] font-sans text-[#9B2C2C] leading-snug">
                  {entry.guardrailReason}
                </div>
              )}
              <div className="text-[10px] text-[#6B645C] truncate">
                {JSON.stringify(entry.args)}
              </div>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
};
