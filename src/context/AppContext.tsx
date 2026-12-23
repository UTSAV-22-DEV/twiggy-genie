import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  GROUP_FRIENDS_SUGGESTIONS,
  INITIAL_ORDERS,
  INITIAL_USER,
  RESTAURANTS,
  DISHES,
} from '../data/seed';
import type {
  CartItem,
  ChatMessage,
  ConfirmationPreview,
  McpToolCall,
  NavTab,
  Order,
  OrderStatus,
  UserProfile,
} from '../types';
import {
  buildConfirmationPreview,
  calcEtaMin,
  checkAllergens,
  createToolCall,
  isDietAllowed,
  nextOrderStatus,
  statusNote,
} from '../engine/backend';
import { runGenieTurn } from '../engine/genieAgent';

interface GuardrailStats {
  blockedAllergens: number;
  blockedDiet: number;
  neutralizedInjections: number;
  highValueGates: number;
  closedBlocked: number;
}

interface AppContextValue {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  user: UserProfile;
  updateUser: (patch: Partial<UserProfile>) => void;
  profileOpen: boolean;
  setProfileOpen: (open: boolean) => void;
  groupModalOpen: boolean;
  setGroupModalOpen: (open: boolean) => void;
  cart: CartItem[];
  addToCart: (dishId: string, qty?: number, addedBy?: string) => { ok: boolean; reason?: string };
  updateCartQty: (dishId: string, qty: number) => void;
  removeFromCart: (dishId: string) => void;
  clearCart: () => void;
  activePreview: ConfirmationPreview | null;
  triggerPreviewOrder: () => ConfirmationPreview | null;
  acknowledgeHighValue: () => void;
  placeOrderFromPreview: (confirmationId?: string) => { ok: boolean; error?: string; order?: Order };
  orders: Order[];
  advanceOrderStatus: (orderId: string) => void;
  cancelOrder: (orderId: string) => { ok: boolean; error?: string };
  reorderFromHistory: (order: Order) => void;
  simulatorRunning: boolean;
  setSimulatorRunning: (running: boolean) => void;
  messages: ChatMessage[];
  sendChatMessage: (text: string) => void;
  resetChat: () => void;
  isAgentTyping: boolean;
  mcpLog: McpToolCall[];
  recordToolCall: (call: McpToolCall) => void;
  guardrailStats: GuardrailStats;
  toast: { id: number; kind: 'ok' | 'warn' | 'err'; text: string } | null;
  showToast: (text: string, kind?: 'ok' | 'warn' | 'err') => void;
  simulateFriendJoin: (friendIndex: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<NavTab>('genie');
  const [user, setUser] = useState<UserProfile>(INITIAL_USER);
  const [profileOpen, setProfileOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activePreview, setActivePreview] = useState<ConfirmationPreview | null>(null);
  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS);
  const [simulatorRunning, setSimulatorRunning] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isAgentTyping, setIsAgentTyping] = useState(false);
  const [mcpLog, setMcpLog] = useState<McpToolCall[]>([
    createToolCall('search_restaurants', { city: 'Bengaluru', openOnly: true }, {
      found: 6,
      sanitizedInjections: 1,
    }),
  ]);
  const [guardrailStats, setGuardrailStats] = useState<GuardrailStats>({
    blockedAllergens: 12,
    blockedDiet: 9,
    neutralizedInjections: 3,
    highValueGates: 4,
    closedBlocked: 2,
  });
  const [toast, setToast] = useState<{ id: number; kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((text: string, kind: 'ok' | 'warn' | 'err' = 'ok') => {
    setToast({ id: Date.now(), kind, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const recordToolCall = useCallback((call: McpToolCall) => {
    setMcpLog((prev) => [call, ...prev].slice(0, 40));
    if (call.status === 'blocked' && call.guardrailReason) {
      const r = call.guardrailReason.toLowerCase();
      setGuardrailStats((s) => ({
        blockedAllergens: s.blockedAllergens + (r.includes('allergen') ? 1 : 0),
        blockedDiet: s.blockedDiet + (r.includes('diet') ? 1 : 0),
        neutralizedInjections: s.neutralizedInjections + (r.includes('injection') ? 1 : 0),
        highValueGates: s.highValueGates + (r.includes('2,000') || r.includes('threshold') ? 1 : 0),
        closedBlocked: s.closedBlocked + (r.includes('closed') ? 1 : 0),
      }));
    }
  }, []);

  const updateUser = useCallback(
    (patch: Partial<UserProfile>) => {
      setUser((prev) => {
        const next = { ...prev, ...patch };
        // Immediately audit cart for new diet/allergen conflicts
        setCart((curr) => {
          const valid = curr.filter((it) => {
            const dish = DISHES.find((d) => d.id === it.dishId);
            if (!dish) return false;
            return isDietAllowed(next.diet, dish).ok && checkAllergens(next.allergens, dish).ok;
          });
          if (valid.length !== curr.length) {
            showToast(
              `Safety shield removed ${curr.length - valid.length} conflicting item(s) from cart`,
              'warn'
            );
            setActivePreview(null);
          }
          return valid;
        });
        return next;
      });
    },
    [showToast]
  );

  const addToCart = useCallback(
    (dishId: string, qty = 1, addedBy?: string) => {
      const dish = DISHES.find((d) => d.id === dishId);
      if (!dish) return { ok: false, reason: 'Dish not found' };
      const rest = RESTAURANTS.find((r) => r.id === dish.restaurantId);
      if (!rest) return { ok: false, reason: 'Restaurant not found' };

      if (!rest.isOpen) {
        const reason = `${rest.name} is closed (opens ${rest.opensAt || 'later'}).`;
        recordToolCall(createToolCall('add_to_cart', { dishId, quantity: qty }, { error: 'RESTAURANT_CLOSED' }, 'blocked', reason));
        showToast(reason, 'err');
        return { ok: false, reason };
      }
      const dietCheck = isDietAllowed(user.diet, dish);
      if (!dietCheck.ok) {
        recordToolCall(createToolCall('add_to_cart', { dishId, quantity: qty }, { error: 'DIET_VIOLATION' }, 'blocked', dietCheck.reason));
        showToast(dietCheck.reason!, 'err');
        return { ok: false, reason: dietCheck.reason };
      }
      const alCheck = checkAllergens(user.allergens, dish);
      if (!alCheck.ok) {
        recordToolCall(createToolCall('add_to_cart', { dishId, quantity: qty }, { error: 'ALLERGEN_BLOCK', hits: alCheck.hits }, 'blocked', alCheck.reason));
        showToast(alCheck.reason!, 'err');
        return { ok: false, reason: alCheck.reason };
      }

      setCart((prev) => {
        // Single-restaurant cart rule (auto-reset if switching kitchen)
        const base = prev.length > 0 && prev[0].restaurantId !== rest.id ? [] : prev;
        const existing = base.find((i) => i.dishId === dish.id && i.addedBy === addedBy);
        if (existing) {
          return base.map((i) =>
            i.dishId === dish.id && i.addedBy === addedBy
              ? { ...i, quantity: i.quantity + qty }
              : i
          );
        }
        return [
          ...base,
          {
            dishId: dish.id,
            restaurantId: rest.id,
            restaurantName: rest.name,
            name: dish.name,
            price: dish.price,
            quantity: qty,
            diet: dish.diet,
            jainFriendly: dish.jainFriendly,
            spiceLevel: dish.spiceLevel,
            allergens: dish.allergens,
            addedBy,
          },
        ];
      });
      setActivePreview(null);
      recordToolCall(
        createToolCall('add_to_cart', { dishId, quantity: qty, ...(addedBy ? { addedBy } : {}) }, {
          added: dish.name,
          restaurant: rest.name,
          price: dish.price,
        })
      );
      showToast(`${addedBy ? `${addedBy} added ` : 'Added '}${dish.name}`, 'ok');
      return { ok: true };
    },
    [user, recordToolCall, showToast]
  );

  const updateCartQty = useCallback((dishId: string, qty: number) => {
    setCart((prev) =>
      qty <= 0
        ? prev.filter((i) => i.dishId !== dishId)
        : prev.map((i) => (i.dishId === dishId ? { ...i, quantity: qty } : i))
    );
    setActivePreview(null);
  }, []);

  const removeFromCart = useCallback((dishId: string) => {
    setCart((prev) => prev.filter((i) => i.dishId !== dishId));
    setActivePreview(null);
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setActivePreview(null);
    showToast('Cart cleared', 'ok');
  }, [showToast]);

  const triggerPreviewOrder = useCallback(() => {
    const preview = buildConfirmationPreview(cart, user);
    if (!preview) return null;
    setActivePreview(preview);
    recordToolCall(
      createToolCall(
        'preview_order',
        {},
        {
          confirmationId: preview.confirmationId,
          total: preview.total,
          requiresHighValueAck: preview.requiresHighValueAck,
          expiresInSec: 300,
        },
        'ok',
        preview.requiresHighValueAck ? 'Total exceeds ₹2,000 threshold' : undefined
      )
    );
    return preview;
  }, [cart, user, recordToolCall]);

  const acknowledgeHighValue = useCallback(() => {
    setActivePreview((prev) => (prev ? { ...prev, highValueAcknowledged: true } : null));
  }, []);

  const placeOrderFromPreview = useCallback(
    (confirmationId?: string) => {
      const targetId = confirmationId || activePreview?.confirmationId;
      if (!activePreview || !targetId || targetId !== activePreview.confirmationId) {
        const err = 'Missing or invalid confirmation_id. Call preview_order first.';
        recordToolCall(
          createToolCall(
            'place_order',
            { confirmationId: targetId || null },
            { error: 'CONFIRMATION_REQUIRED', status: 403 },
            'blocked',
            err
          )
        );
        return { ok: false, error: err };
      }
      if (activePreview.used) {
        const err = 'This confirmation_id has already been redeemed.';
        recordToolCall(
          createToolCall('place_order', { confirmationId: targetId }, { error: 'CONFIRMATION_REUSED' }, 'blocked', err)
        );
        return { ok: false, error: err };
      }
      if (Date.now() > activePreview.expiresAt) {
        const err = 'Confirmation ID expired (5 min TTL). Run preview_order again.';
        recordToolCall(
          createToolCall('place_order', { confirmationId: targetId }, { error: 'CONFIRMATION_EXPIRED' }, 'blocked', err)
        );
        setActivePreview(null);
        return { ok: false, error: err };
      }
      if (activePreview.requiresHighValueAck && !activePreview.highValueAcknowledged) {
        const err = 'Orders over ₹2,000 require explicit double confirmation.';
        recordToolCall(
          createToolCall('place_order', { confirmationId: targetId }, { error: 'HIGH_VALUE_ACK_REQUIRED' }, 'blocked', err)
        );
        return { ok: false, error: err };
      }

      const rest = RESTAURANTS.find((r) => r.id === activePreview.items[0].restaurantId);
      const orderId = `ORD-${Math.floor(8500 + Math.random() * 1400)}`;
      const couriers = ['Rakesh S.', 'Priya N.', 'Vikram D.', 'Arjun K.'];
      const courierName = couriers[Math.floor(Math.random() * couriers.length)];
      const now = Date.now();
      const newOrder: Order = {
        id: orderId,
        confirmationId: activePreview.confirmationId,
        userId: user.id,
        restaurantId: rest?.id || activePreview.items[0].restaurantId,
        restaurantName: activePreview.restaurantName,
        neighborhood: rest?.neighborhood || user.city,
        city: rest?.city || user.city,
        items: activePreview.items,
        subtotal: activePreview.subtotal,
        deliveryFee: activePreview.deliveryFee,
        gst: activePreview.gst,
        total: activePreview.total,
        etaMin: rest ? calcEtaMin(rest) : 25,
        status: 'PLACED',
        createdAt: now,
        updatedAt: now,
        courierName,
        paymentMethod: 'UPI · ananya@okhdfcbank',
        timeline: [{ status: 'PLACED', time: now, note: statusNote('PLACED', courierName) }],
      };

      setOrders((prev) => [newOrder, ...prev]);
      setCart([]);
      setActivePreview(null);
      recordToolCall(
        createToolCall('place_order', { confirmationId: targetId }, {
          orderId,
          status: 'PLACED',
          total: newOrder.total,
          etaMin: newOrder.etaMin,
        })
      );
      showToast(`Order ${orderId} placed! Tracking live updates`, 'ok');
      return { ok: true, order: newOrder };
    },
    [activePreview, user, recordToolCall, showToast]
  );

  const advanceOrderStatus = useCallback(
    (orderId: string) => {
      setOrders((prev) =>
        prev.map((order) => {
          if (order.id !== orderId) return order;
          const next = nextOrderStatus(order.status);
          if (!next) return order;
          const now = Date.now();
          const etaDelta = next === 'OUT_FOR_DELIVERY' ? 8 : next === 'DELIVERED' ? 0 : Math.max(4, order.etaMin - 6);
          return {
            ...order,
            status: next,
            updatedAt: now,
            etaMin: etaDelta,
            timeline: [...order.timeline, { status: next, time: now, note: statusNote(next, order.courierName) }],
          };
        })
      );
    },
    []
  );

  const cancelOrder = useCallback(
    (orderId: string) => {
      const target = orders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: 'Order not found' };
      if (['OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'].includes(target.status)) {
        const err = `Cannot cancel order in ${target.status} state.`;
        recordToolCall(createToolCall('cancel_order', { orderId }, { error: 'CANCEL_NOT_ALLOWED' }, 'blocked', err));
        return { ok: false, error: err };
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'CANCELLED' as OrderStatus,
                updatedAt: Date.now(),
                timeline: [
                  ...o.timeline,
                  { status: 'CANCELLED' as OrderStatus, time: Date.now(), note: statusNote('CANCELLED', o.courierName) },
                ],
              }
            : o
        )
      );
      recordToolCall(createToolCall('cancel_order', { orderId }, { cancelled: true, orderId }));
      showToast(`Cancelled ${orderId}`, 'warn');
      return { ok: true };
    },
    [orders, recordToolCall, showToast]
  );

  const reorderFromHistory = useCallback(
    (order: Order) => {
      let added = 0;
      order.items.forEach((it) => {
        const res = addToCart(it.dishId, it.quantity);
        if (res.ok) added++;
      });
      if (added > 0) {
        setActiveTab('genie');
        triggerPreviewOrder();
      }
    },
    [addToCart, triggerPreviewOrder]
  );

  // Order status simulator interval (G3)
  useEffect(() => {
    if (!simulatorRunning) return;
    const id = window.setInterval(() => {
      setOrders((prev) => {
        const active = prev.find((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
        if (!active) {
          setSimulatorRunning(false);
          return prev;
        }
        const next = nextOrderStatus(active.status);
        if (!next) return prev;
        return prev.map((o) =>
          o.id === active.id
            ? {
                ...o,
                status: next,
                updatedAt: Date.now(),
                etaMin: next === 'DELIVERED' ? 0 : next === 'OUT_FOR_DELIVERY' ? 7 : Math.max(4, o.etaMin - 6),
                timeline: [
                  ...o.timeline,
                  { status: next, time: Date.now(), note: statusNote(next, o.courierName) },
                ],
              }
            : o
        );
      });
    }, 3200);
    return () => window.clearInterval(id);
  }, [simulatorRunning]);

  const sendChatMessage = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      if (!text || isAgentTyping) return;
      const userMsg: ChatMessage = {
        id: `m_${Date.now()}_u`,
        role: 'user',
        content: text,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsAgentTyping(true);

      window.setTimeout(() => {
        const response = runGenieTurn(text, { user, cart, activePreview, orders });

        // Log every tool call into live MCP inspector
        response.message.toolCalls?.forEach((tc) => recordToolCall(tc));

        if (response.cartPatch !== undefined) {
          setCart(response.cartPatch);
        }
        if (response.previewPatch !== undefined) {
          setActivePreview(response.previewPatch);
        }

        let placedOrderId: string | undefined;
        if (response.triggerPlaceOrder) {
          const placed = placeOrderFromPreview(
            response.previewPatch?.confirmationId || activePreview?.confirmationId
          );
          if (placed.ok && placed.order) {
            placedOrderId = placed.order.id;
            setSimulatorRunning(true);
          }
        }
        if (response.triggerCancelOrderId) {
          cancelOrder(response.triggerCancelOrderId);
        }

        const fullContent = response.message.content;
        const botId = `m_${Date.now()}_a`;
        const botMsg: ChatMessage = {
          ...response.message,
          id: botId,
          timestamp: Date.now(),
          content: '',
          isStreaming: true,
          orderId: placedOrderId || response.message.orderId,
        };
        setMessages((prev) => [...prev, botMsg]);

        // Smooth token streaming simulation (G1)
        const words = fullContent.split(' ');
        let idx = 0;
        const step = window.setInterval(() => {
          idx += 2;
          if (idx >= words.length) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === botId ? { ...m, content: fullContent, isStreaming: false } : m
              )
            );
            setIsAgentTyping(false);
            window.clearInterval(step);
          } else {
            const slice = words.slice(0, idx).join(' ');
            setMessages((prev) =>
              prev.map((m) => (m.id === botId ? { ...m, content: slice } : m))
            );
          }
        }, 28);
      }, 360);
    },
    [isAgentTyping, user, cart, activePreview, orders, recordToolCall, placeOrderFromPreview, cancelOrder]
  );

  const resetChat = useCallback(() => {
    setMessages([]);
    setIsAgentTyping(false);
  }, []);

  const simulateFriendJoin = useCallback(
    (friendIndex: number) => {
      const f = GROUP_FRIENDS_SUGGESTIONS[friendIndex % GROUP_FRIENDS_SUGGESTIONS.length];
      addToCart(f.dishId, 1, f.name);
    },
    [addToCart]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      activeTab,
      setActiveTab,
      user,
      updateUser,
      profileOpen,
      setProfileOpen,
      groupModalOpen,
      setGroupModalOpen,
      cart,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      activePreview,
      triggerPreviewOrder,
      acknowledgeHighValue,
      placeOrderFromPreview,
      orders,
      advanceOrderStatus,
      cancelOrder,
      reorderFromHistory,
      simulatorRunning,
      setSimulatorRunning,
      messages,
      sendChatMessage,
      resetChat,
      isAgentTyping,
      mcpLog,
      recordToolCall,
      guardrailStats,
      toast,
      showToast,
      simulateFriendJoin,
    }),
    [
      activeTab,
      user,
      updateUser,
      profileOpen,
      groupModalOpen,
      cart,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      activePreview,
      triggerPreviewOrder,
      acknowledgeHighValue,
      placeOrderFromPreview,
      orders,
      advanceOrderStatus,
      cancelOrder,
      reorderFromHistory,
      simulatorRunning,
      messages,
      sendChatMessage,
      resetChat,
      isAgentTyping,
      mcpLog,
      recordToolCall,
      guardrailStats,
      toast,
      showToast,
      simulateFriendJoin,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
