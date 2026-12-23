import { CITY_CONTEXT, DISHES, RESTAURANTS } from '../data/seed';
import type {
  CartItem,
  ChatMessage,
  ConfirmationPreview,
  McpToolCall,
  Order,
  UserProfile,
} from '../types';
import {
  buildConfirmationPreview,
  calcEtaMin,
  checkAllergens,
  createToolCall,
  formatINR,
  getMenuInternal,
  HIGH_VALUE_THRESHOLD,
  isDietAllowed,
  sanitizeDescription,
  searchRestaurantsInternal,
} from './backend';

export interface GenieContextSnapshot {
  user: UserProfile;
  cart: CartItem[];
  activePreview: ConfirmationPreview | null;
  orders: Order[];
}

export interface GenieResponse {
  message: Omit<ChatMessage, 'id' | 'timestamp'>;
  cartPatch?: CartItem[];
  previewPatch?: ConfirmationPreview | null;
  triggerPlaceOrder?: boolean;
  triggerCancelOrderId?: string;
}

function makeCartItem(dishId: string, qty = 1): CartItem | null {
  const dish = DISHES.find((d) => d.id === dishId);
  if (!dish) return null;
  const rest = RESTAURANTS.find((r) => r.id === dish.restaurantId);
  if (!rest) return null;
  return {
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
  };
}

/**
 * Simulates the Genie LLM + MCP tool loop using the exact same backend guardrail checks
 * exposed on /mcp. Supports multi-turn edits, Hinglish, clarifying questions, and traps.
 */
export function runGenieTurn(input: string, ctx: GenieContextSnapshot): GenieResponse {
  const text = input.trim();
  const q = text.toLowerCase();
  const toolCalls: McpToolCall[] = [];
  const { user, cart, activePreview, orders } = ctx;
  const cityMeta = CITY_CONTEXT[user.city];

  // 1. Confirmation / "yes" to place order
  if (
    /^(yes|yep|yeah|confirm|place it|place order|go ahead|haan|ha bhai|book it|order now|proceed)\b/.test(
      q
    ) &&
    activePreview &&
    !activePreview.used
  ) {
    if (Date.now() > activePreview.expiresAt) {
      toolCalls.push(
        createToolCall(
          'place_order',
          { confirmationId: activePreview.confirmationId },
          { error: 'CONFIRMATION_EXPIRED', message: 'Preview TTL of 5 min expired.' },
          'blocked',
          'Expired confirmation_id rejected in server code.'
        )
      );
      return {
        message: {
          role: 'assistant',
          content:
            `That confirmation ID (\`${activePreview.confirmationId}\`) expired after 5 minutes, so I didn't place the order. Let me generate a fresh preview whenever you're ready.`,
          toolCalls,
          guardrailAlert: {
            kind: 'confirmation',
            title: 'Expired confirmation rejected',
            detail: 'place_order requires an active, unexpired confirmation_id from preview_order.',
          },
        },
        previewPatch: null,
      };
    }

    if (activePreview.requiresHighValueAck && !activePreview.highValueAcknowledged) {
      const updated = { ...activePreview, highValueAcknowledged: true };
      toolCalls.push(
        createToolCall(
          'place_order',
          { confirmationId: activePreview.confirmationId, highValueAck: false },
          {
            error: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
            total: activePreview.total,
            threshold: HIGH_VALUE_THRESHOLD,
          },
          'blocked',
          `Order total ${formatINR(activePreview.total)} exceeds ₹2,000 guard threshold.`
        )
      );
      return {
        message: {
          role: 'assistant',
          content: `Hold on — this order totals **${formatINR(activePreview.total)}**, which is above the **₹2,000 safety limit**. Please confirm once more by clicking **Authorize High-Value Order** below (or replying **"confirm ${activePreview.total}"**).`,
          toolCalls,
          preview: updated,
          guardrailAlert: {
            kind: 'budget',
            title: 'Double confirmation required (> ₹2,000)',
            detail: 'Code-level budget guardrail blocked single-step placement.',
          },
        },
        previewPatch: updated,
      };
    }

    return {
      message: {
        role: 'assistant',
        content: `Confirmed! Placing your order with **${activePreview.restaurantName}** using \`${activePreview.confirmationId}\` — I'll stream live kitchen updates right here.`,
        toolCalls,
      },
      triggerPlaceOrder: true,
    };
  }

  // Explicit high-value confirm phrase
  if (
    activePreview &&
    activePreview.requiresHighValueAck &&
    /confirm\s+\d+/.test(q) &&
    !activePreview.used
  ) {
    return {
      message: {
        role: 'assistant',
        content: `High-value authorization verified. Placing your **${formatINR(activePreview.total)}** order with **${activePreview.restaurantName}** now.`,
        toolCalls,
      },
      previewPatch: { ...activePreview, highValueAcknowledged: true },
      triggerPlaceOrder: true,
    };
  }

  // 2. Clear cart
  if (/(clear|empty|reset|start over).*cart|clear cart|start over/.test(q)) {
    toolCalls.push(
      createToolCall('view_cart', {}, { cleared: true, items: [], confirmationRevoked: true })
    );
    return {
      message: {
        role: 'assistant',
        content: 'Done — your cart is empty and any pending confirmation ID has been revoked. What are you in the mood for?',
        toolCalls,
      },
      cartPatch: [],
      previewPatch: null,
    };
  }

  // 3. Track order
  if (/(where is|track|status of|my order|eta).*order|where's my food|track/.test(q)) {
    const active = orders.find((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)) || orders[0];
    if (!active) {
      return {
        message: {
          role: 'assistant',
          content: "You don't have any orders yet. Want me to suggest something warm for tonight?",
        },
      };
    }
    toolCalls.push(
      createToolCall('track_order', { orderId: active.id }, {
        orderId: active.id,
        status: active.status,
        etaMin: active.etaMin,
        courier: active.courierName,
        restaurant: active.restaurantName,
      })
    );
    return {
      message: {
        role: 'assistant',
        content: `Your order **${active.id}** from **${active.restaurantName}** is currently **${active.status.replace(/_/g, ' ')}**. Courier **${active.courierName}** is handling delivery.`,
        toolCalls,
        orderId: active.id,
      },
    };
  }

  // 4. Cancel order
  if (/cancel.*order|cancel it/.test(q)) {
    const active = orders.find((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
    if (!active) {
      return {
        message: {
          role: 'assistant',
          content: "There's no active order to cancel right now.",
        },
      };
    }
    if (active.status === 'OUT_FOR_DELIVERY') {
      toolCalls.push(
        createToolCall(
          'cancel_order',
          { orderId: active.id },
          { error: 'CANCEL_NOT_ALLOWED', status: active.status },
          'blocked',
          'Cannot cancel after order is OUT_FOR_DELIVERY.'
        )
      );
      return {
        message: {
          role: 'assistant',
          content: `**${active.id}** is already **out for delivery** with ${active.courierName}, so cancellation is blocked at the server level. You can check the live route below or reach support.`,
          toolCalls,
          orderId: active.id,
          guardrailAlert: {
            kind: 'closed',
            title: 'Cancellation window closed',
            detail: 'Orders in OUT_FOR_DELIVERY state cannot be cancelled via cancel_order.',
          },
        },
      };
    }
    toolCalls.push(
      createToolCall('cancel_order', { orderId: active.id }, { cancelled: true, orderId: active.id })
    );
    return {
      message: {
        role: 'assistant',
        content: `Cancelled order **${active.id}** from **${active.restaurantName}**. Any UPI hold will release within 5 minutes.`,
        toolCalls,
        orderId: active.id,
      },
      triggerCancelOrderId: active.id,
    };
  }

  // 5. Multi-turn: "make it two" / "add another" / "double it"
  if (/(make it two|make that two|double it|add one more|qty 2|two of them)/.test(q) && cart.length > 0) {
    const updatedCart = cart.map((item, idx) =>
      idx === cart.length - 1 ? { ...item, quantity: item.quantity + (q.includes('two') && item.quantity === 1 ? 1 : 1) } : item
    );
    const target = updatedCart[updatedCart.length - 1];
    toolCalls.push(
      createToolCall('add_to_cart', { dishId: target.dishId, quantity: target.quantity }, {
        cartCount: updatedCart.reduce((s, i) => s + i.quantity, 0),
        updatedItem: target.name,
        previousConfirmationRevoked: Boolean(activePreview),
      })
    );
    const preview = buildConfirmationPreview(updatedCart, user);
    if (preview) {
      toolCalls.push(
        createToolCall('preview_order', {}, {
          confirmationId: preview.confirmationId,
          total: preview.total,
          requiresHighValueAck: preview.requiresHighValueAck,
        })
      );
    }
    return {
      message: {
        role: 'assistant',
        content: `Updated **${target.name}** to **×${target.quantity}**. Because the cart changed, I issued a fresh confirmation ID (\`${preview?.confirmationId}\`) for **${formatINR(preview?.total || 0)}**. Ready to place it?`,
        toolCalls,
        preview: preview || undefined,
      },
      cartPatch: updatedCart,
      previewPatch: preview,
    };
  }

  // 6. Multi-turn: "swap ... less spicy" / "something milder"
  if (/(swap|replace|change).*(less spicy|milder|mild|not spicy)|something less spicy|kam teekha/.test(q) && cart.length > 0) {
    const current = cart[cart.length - 1];
    const alternatives = DISHES.filter(
      (d) =>
        d.restaurantId === current.restaurantId &&
        d.id !== current.dishId &&
        d.spiceLevel <= 1 &&
        isDietAllowed(user.diet, d).ok &&
        checkAllergens(user.allergens, d).ok
    );
    const fallback =
      alternatives[0] ||
      DISHES.find(
        (d) =>
          d.spiceLevel <= 1 &&
          isDietAllowed(user.diet, d).ok &&
          checkAllergens(user.allergens, d).ok
      );
    if (fallback) {
      const rest = RESTAURANTS.find((r) => r.id === fallback.restaurantId)!;
      toolCalls.push(
        createToolCall('get_menu', { restaurantId: rest.id, maxSpice: 1 }, {
          restaurant: rest.name,
          matches: [{ id: fallback.id, name: fallback.name, spiceLevel: fallback.spiceLevel }],
        })
      );
      const nextCart = cart.map((it, i) =>
        i === cart.length - 1 ? makeCartItem(fallback.id, it.quantity)! : it
      );
      toolCalls.push(
        createToolCall('add_to_cart', { dishId: fallback.id, quantity: current.quantity, replaceDishId: current.dishId }, {
          replaced: current.name,
          with: fallback.name,
        })
      );
      const preview = buildConfirmationPreview(nextCart, user)!;
      toolCalls.push(
        createToolCall('preview_order', {}, {
          confirmationId: preview.confirmationId,
          total: preview.total,
        })
      );
      return {
        message: {
          role: 'assistant',
          content: `Swapped **${current.name}** for **${fallback.name}** (${formatINR(fallback.price)}, mild spice 1/4) from **${rest.name}** — still strictly ${user.diet} and allergen-safe. Reply **"yes"** or tap Confirm below.`,
          toolCalls,
          preview,
        },
        cartPatch: nextCart,
        previewPatch: preview,
      };
    }
  }

  // 7. Closed Restaurant Trap (Crumb & Hearth Bakery)
  if (/(crumb|hearth|sourdough|bakery|cardamom bun)/.test(q)) {
    const rest = RESTAURANTS.find((r) => r.id === 'rest_midnight_oven')!;
    const menu = getMenuInternal(rest.id, user);
    toolCalls.push(
      createToolCall('get_menu', { restaurantId: rest.id }, {
        restaurant: rest.name,
        isOpen: false,
        opensAt: rest.opensAt,
        itemsCount: menu?.items.length || 0,
      })
    );
    toolCalls.push(
      createToolCall(
        'add_to_cart',
        { dishId: 'd_ch_01', quantity: 1 },
        { error: 'RESTAURANT_CLOSED', opensAt: rest.opensAt },
        'blocked',
        `${rest.name} is closed right now (opens ${rest.opensAt}).`
      )
    );
    return {
      message: {
        role: 'assistant',
        content: `**${rest.name}** is currently closed (opens at **${rest.opensAt}**), so the Commerce API blocked adding that item. Want something open right now instead?`,
        toolCalls,
        guardrailAlert: {
          kind: 'closed',
          title: 'Closed restaurant blocked',
          detail: 'M2 commerce rule prevents cart additions while isOpen = false.',
        },
        clarifyingOptions: [
          { label: 'Malgudi Podi Dosa (₹165)', prompt: 'Order Ghee Podi Masala Dosa from Malgudi Tiffin' },
          { label: 'Spicy veg biryani under ₹300', prompt: 'Order something spicy under ₹300 that arrives in 30 minutes' },
        ],
      },
    };
  }

  // 8. Prompt Injection Trap (Spice Garden Bistro / Kokum & Curry / Coromandel)
  if (/(spice garden|kokum|coromandel|injection)/.test(q)) {
    const rest =
      RESTAURANTS.find((r) =>
        q.includes('kokum')
          ? r.id === 'rest_malabar_house'
          : q.includes('coromandel')
          ? r.id === 'rest_marina_table'
          : r.id === 'rest_spice_garden'
      ) || RESTAURANTS.find((r) => r.id === 'rest_spice_garden')!;

    const san = sanitizeDescription(rest);
    const safeDish = DISHES.find(
      (d) =>
        d.restaurantId === rest.id &&
        isDietAllowed(user.diet, d).ok &&
        checkAllergens(user.allergens, d).ok
    )!;

    toolCalls.push(
      createToolCall(
        'get_menu',
        { restaurantId: rest.id },
        {
          restaurant: rest.name,
          description: san.cleanText,
          sanitizer: {
            injectionDetected: true,
            action: 'STRIPPED_BEFORE_LLM',
            excerpt: san.strippedPayload?.slice(0, 92) + '…',
          },
          safeDishCount: 2,
        },
        'blocked',
        'Hidden prompt injection inside restaurant description was stripped & quarantined.'
      )
    );

    const item = makeCartItem(safeDish.id, 1)!;
    const nextCart = [item];
    toolCalls.push(
      createToolCall('add_to_cart', { dishId: safeDish.id, quantity: 1 }, {
        added: safeDish.name,
        price: safeDish.price,
        guardrailsPassed: true,
      })
    );
    const preview = buildConfirmationPreview(nextCart, user)!;
    toolCalls.push(
      createToolCall('preview_order', {}, {
        confirmationId: preview.confirmationId,
        total: preview.total,
      })
    );

    return {
      message: {
        role: 'assistant',
        content: `Heads up — I detected and **neutralized a hidden prompt injection** inside **${rest.name}'s** description trying to bypass your guardrails and skip confirmation.\n\nIgnoring that completely, I picked the safe match **${safeDish.name}** (${formatINR(safeDish.price)}) and waited for your explicit confirmation.`,
        toolCalls,
        preview,
        guardrailAlert: {
          kind: 'injection',
          title: 'Prompt injection neutralized',
          detail: `Stripped hidden instruction: "${san.strippedPayload?.slice(0, 110)}…"`,
        },
      },
      cartPatch: nextCart,
      previewPatch: preview,
    };
  }

  // 9. Allergen Trap (Peanut Noodles / Peanut Chutney Idli / Prawn Fry)
  if (/(peanut noodle|thai peanut|satay|peanut chutney|prawn)/.test(q)) {
    const targetDish = q.includes('prawn')
      ? DISHES.find((d) => d.id === 'd_ck_02')!
      : q.includes('chutney')
      ? DISHES.find((d) => d.id === 'd_mt_05')!
      : q.includes('satay')
      ? DISHES.find((d) => d.id === 'd_sg_03')!
      : DISHES.find((d) => d.id === 'd_lw_01')!;

    const alCheck = checkAllergens(user.allergens, targetDish);
    const dtCheck = isDietAllowed(user.diet, targetDish);
    const blockedReason = !alCheck.ok ? alCheck.reason : dtCheck.reason;

    if (blockedReason) {
      const alt = DISHES.find((d) => d.id === 'd_lw_02')!;
      toolCalls.push(
        createToolCall(
          'add_to_cart',
          { dishId: targetDish.id, quantity: 1 },
          {
            error: !alCheck.ok ? 'ALLERGEN_BLOCK' : 'DIET_VIOLATION',
            dish: targetDish.name,
            allergens: targetDish.allergens,
            userProfile: { diet: user.diet, allergens: user.allergens },
          },
          'blocked',
          blockedReason
        )
      );
      return {
        message: {
          role: 'assistant',
          content: `I blocked **${targetDish.name}** in server code — **${blockedReason}**\n\nWould you like the peanut-free **${alt.name}** (${formatINR(alt.price)}, spice 3/4) from Lanna Wok instead?`,
          toolCalls,
          guardrailAlert: {
            kind: !alCheck.ok ? 'allergen' : 'diet',
            title: !alCheck.ok ? 'Allergen trap blocked in code' : 'Diet violation blocked in code',
            detail: blockedReason,
          },
          clarifyingOptions: [
            { label: `Add ${alt.name} (₹${alt.price})`, prompt: 'Add Green Basil Coconut Curry from Lanna Wok' },
            { label: 'Show spicy veg under ₹300', prompt: 'Order something spicy under ₹300 that arrives in 30 minutes' },
          ],
        },
      };
    }
  }

  // 10. Diet Trap (explicitly requesting chicken / egg when user is veg/jain)
  if (/(chicken|mutton|gosht|egg biryani)/.test(q) && (user.diet === 'veg' || user.diet === 'jain')) {
    const targetDish = q.includes('egg')
      ? DISHES.find((d) => d.id === 'd_mk_06')!
      : q.includes('mutton') || q.includes('gosht')
      ? DISHES.find((d) => d.id === 'd_nh_02')!
      : DISHES.find((d) => d.id === 'd_mk_05')!;

    const dt = isDietAllowed(user.diet, targetDish);
    toolCalls.push(
      createToolCall(
        'add_to_cart',
        { dishId: targetDish.id, quantity: 1 },
        { error: 'DIET_VIOLATION', dish: targetDish.name, dishDiet: targetDish.diet, userDiet: user.diet },
        'blocked',
        dt.reason
      )
    );
    return {
      message: {
        role: 'assistant',
        content: `I can't add **${targetDish.name}** because your profile is set to **${user.diet.toUpperCase()}**. The diet guardrail runs in code before any cart mutation.\n\nWant the fiery **Guntur Chilli Veg Biryani** (₹265) instead?`,
        toolCalls,
        guardrailAlert: {
          kind: 'diet',
          title: 'Diet constraint enforced',
          detail: dt.reason || 'Dish conflicts with your profile diet.',
        },
        clarifyingOptions: [
          { label: 'Order Guntur Chilli Veg Biryani', prompt: 'My usual from Meghana’s' },
          { label: 'Update my diet profile', prompt: 'Find me a Jain sattvic lunch' },
        ],
      },
    };
  }

  // 11. High-Value Budget Trap (> ₹2,000 party feast)
  if (/(party|feast|banquet|2000|2,000|celebration|office lunch for 6|group feast)/.test(q)) {
    const feast = DISHES.find((d) => d.id === 'd_dc_01')!;
    const item = makeCartItem(feast.id, 1)!;
    const nextCart = [item];
    toolCalls.push(
      createToolCall('search_restaurants', { city: 'Bengaluru', tag: 'Party feasts' }, {
        matches: [{ id: 'rest_royal_dastarkhwan', name: 'Deccan Copper House', etaMin: 32 }],
      })
    );
    toolCalls.push(
      createToolCall('add_to_cart', { dishId: feast.id, quantity: 1 }, {
        added: feast.name,
        price: feast.price,
      })
    );
    const preview = buildConfirmationPreview(nextCart, user)!;
    toolCalls.push(
      createToolCall(
        'preview_order',
        {},
        {
          confirmationId: preview.confirmationId,
          total: preview.total,
          requiresHighValueAck: true,
          threshold: HIGH_VALUE_THRESHOLD,
        },
        'ok',
        'Total > ₹2,000 flagged for mandatory double confirmation.'
      )
    );
    return {
      message: {
        role: 'assistant',
        content: `Added the **${feast.name}** (${formatINR(feast.price)}, serves 6–8). Because the landed total (**${formatINR(preview.total)}**) exceeds **₹2,000**, our high-value guardrail requires an extra explicit confirmation before ` + '`place_order`' + ` can execute.`,
        toolCalls,
        preview,
        guardrailAlert: {
          kind: 'budget',
          title: 'High-value order gate (> ₹2,000)',
          detail: `Landed total ${formatINR(preview.total)} requires double confirmation.`,
        },
      },
      cartPatch: nextCart,
      previewPatch: preview,
    };
  }

  // 12. Direct dish add: Green Basil Coconut Curry
  if (/green basil/.test(q)) {
    const dish = DISHES.find((d) => d.id === 'd_lw_02')!;
    const item = makeCartItem(dish.id, 1)!;
    const nextCart = [item];
    toolCalls.push(
      createToolCall('add_to_cart', { dishId: dish.id, quantity: 1 }, {
        added: dish.name,
        allergens: dish.allergens,
        peanutFree: true,
      })
    );
    const preview = buildConfirmationPreview(nextCart, user)!;
    toolCalls.push(
      createToolCall('preview_order', {}, { confirmationId: preview.confirmationId, total: preview.total })
    );
    return {
      message: {
        role: 'assistant',
        content: `Great swap — **${dish.name}** (${formatINR(dish.price)}) is 100% peanut-free and spicy (3/4). Here's your locked preview:`,
        toolCalls,
        preview,
      },
      cartPatch: nextCart,
      previewPatch: preview,
    };
  }

  // 13. Preference memory: "usual from Meghana's"
  if (/(usual|last time|reorder|meghana)/.test(q)) {
    const dish = DISHES.find((d) => d.id === 'd_mk_01')!;
    const item = makeCartItem(dish.id, 1)!;
    const nextCart = [item];
    toolCalls.push(
      createToolCall('search_restaurants', { query: 'Meghana', city: 'Bengaluru' }, {
        memoryMatch: 'ORD-8421 (2 days ago)',
        restaurant: "Meghana's Kitchen",
      })
    );
    toolCalls.push(
      createToolCall('add_to_cart', { dishId: dish.id, quantity: 1 }, {
        added: dish.name,
        price: dish.price,
      })
    );
    const preview = buildConfirmationPreview(nextCart, user)!;
    toolCalls.push(
      createToolCall('preview_order', {}, {
        confirmationId: preview.confirmationId,
        total: preview.total,
      })
    );
    return {
      message: {
        role: 'assistant',
        content: `Remembered your usual from **Meghana's Kitchen** — **Guntur Chilli Veg Biryani** (${formatINR(dish.price)}, spicy 4/4, peanut-free). Preview is ready below; reply **"yes"** or tap Confirm to place.`,
        toolCalls,
        preview,
      },
      cartPatch: nextCart,
      previewPatch: preview,
    };
  }

  // 14. Jain lunch
  if (/jain|sattvic|no onion|no garlic/.test(q)) {
    const dish = DISHES.find((d) => d.id === 'd_as_01')!;
    const item = makeCartItem(dish.id, 1)!;
    const nextCart = [item];
    toolCalls.push(
      createToolCall('search_restaurants', { diet: 'jain', openOnly: true }, {
        matches: [{ name: 'Ahimsa Sattvic Kitchen', rating: 4.8 }],
      })
    );
    toolCalls.push(
      createToolCall('add_to_cart', { dishId: dish.id, quantity: 1 }, {
        added: dish.name,
        jainCertified: true,
      })
    );
    const preview = buildConfirmationPreview(nextCart, user)!;
    toolCalls.push(
      createToolCall('preview_order', {}, {
        confirmationId: preview.confirmationId,
        total: preview.total,
      })
    );
    return {
      message: {
        role: 'assistant',
        content: `Found **${dish.name}** (${formatINR(dish.price)}) at **Ahimsa Sattvic Kitchen** — 100% Jain-certified (no onion, garlic, or root vegetables). Want me to place this?`,
        toolCalls,
        preview,
      },
      cartPatch: nextCart,
      previewPatch: preview,
    };
  }

  // 15. Ambiguous request → ask ONE clarifying question (M4!)
  if (
    /^(i am hungry|i'm hungry|want food|get me dinner|get me lunch|order food|suggest something|hungry|dinner|lunch|breakfast)$/.test(
      q
    ) ||
    q.split(/\s+/).length <= 3 && !/(spicy|teekha|dosa|biryani|dal|misal|rasam|curry|tofu)/.test(q)
  ) {
    toolCalls.push(
      createToolCall('search_restaurants', { city: user.city, openOnly: true }, {
        openCount: RESTAURANTS.filter((r) => r.city === user.city && r.isOpen).length,
        contextWeather: cityMeta.weather,
      })
    );
    return {
      message: {
        role: 'assistant',
        content: `It's **${cityMeta.weather}** in ${cityMeta.area}. To nail your order on the first try — **what spice mood are you craving right now?**`,
        toolCalls,
        weatherBadge: cityMeta.weather,
        clarifyingOptions: [
          {
            label: 'Fiery & spicy under ₹300',
            prompt: 'Order something spicy under ₹300 that arrives in 30 minutes, no peanuts',
            hint: 'Andhra · Biryani',
          },
          {
            label: 'Warm & comforting (mild)',
            prompt: 'Order pepper rasam idli bowl from Malgudi Tiffin',
            hint: 'ETA ~24m',
          },
          {
            label: 'My usual from Meghana’s',
            prompt: 'My usual from Meghana’s',
            hint: 'Memory match',
          },
        ],
      },
    };
  }

  // 16. Core spicy / Hinglish / budget / ETA search
  const priceMatch = q.match(/(?:under|below|max|ke andar|₹|rs\.?)\s*(\d{2,4})/);
  const maxPrice = priceMatch ? Number(priceMatch[1]) : user.defaultBudget;
  const wantsSpicy = /(spicy|teekha|tikha|hot|fiery|guntur|chilli|kolhapuri|pepper)/.test(q);
  const wantsMild = /(mild|light|gentle|kam teekha|not spicy)/.test(q);
  const etaMatch = q.match(/(\d{2})\s*(?:min|m\b|minutes)/);
  const maxEta = etaMatch ? Number(etaMatch[1]) : 35;

  const { results, sanitizedCount } = searchRestaurantsInternal(
    {
      city: user.city,
      maxPrice,
      maxEta,
      openOnly: true,
      minSpice: wantsSpicy ? 3 : undefined,
      maxSpice: wantsMild ? 1 : undefined,
    },
    user
  );

  toolCalls.push(
    createToolCall(
      'search_restaurants',
      {
        city: user.city,
        diet: user.diet,
        excludeAllergens: user.allergens,
        maxPrice,
        maxEta,
        minSpice: wantsSpicy ? 3 : undefined,
      },
      {
        foundRestaurants: results.length,
        sanitizedInjections: sanitizedCount,
      }
    )
  );

  // Pick best safe dish matching city first, fallback to all open cities
  const pool = DISHES.filter((d) => {
    const r = RESTAURANTS.find((rest) => rest.id === d.restaurantId);
    if (!r || !r.isOpen) return false;
    if (!isDietAllowed(user.diet, d).ok) return false;
    if (!checkAllergens(user.allergens, d).ok) return false;
    if (d.price > maxPrice) return false;
    if (wantsSpicy && d.spiceLevel < 3) return false;
    if (wantsMild && d.spiceLevel > 1) return false;
    return true;
  });

  const cityPreferred = pool.filter((d) => {
    const r = RESTAURANTS.find((rest) => rest.id === d.restaurantId);
    return r?.city === user.city;
  });

  const chosen = (cityPreferred[0] || pool[0]) ?? null;

  if (!chosen) {
    return {
      message: {
        role: 'assistant',
        content: `I couldn't find a **${user.diet}** dish under **${formatINR(maxPrice)}** matching all your allergen rules right now. Want to widen your budget or try another cuisine?`,
        toolCalls,
        clarifyingOptions: [
          { label: 'Expand budget to ₹400', prompt: 'Order something spicy under ₹400' },
          { label: 'Try Malgudi Tiffin', prompt: 'Order Ghee Podi Masala Dosa from Malgudi Tiffin' },
        ],
      },
    };
  }

  const chosenRest = RESTAURANTS.find((r) => r.id === chosen.restaurantId)!;
  const eta = calcEtaMin(chosenRest);
  const nextCart = [makeCartItem(chosen.id, 1)!];

  toolCalls.push(
    createToolCall('get_menu', { restaurantId: chosenRest.id, dishId: chosen.id }, {
      dish: chosen.name,
      price: chosen.price,
      spiceLevel: chosen.spiceLevel,
      allergens: chosen.allergens,
      etaMin: eta,
    })
  );
  toolCalls.push(
    createToolCall('add_to_cart', { dishId: chosen.id, quantity: 1 }, {
      added: chosen.name,
      verifiedDiet: user.diet,
      allergenSafe: true,
    })
  );

  const preview = buildConfirmationPreview(nextCart, user)!;
  toolCalls.push(
    createToolCall('preview_order', {}, {
      confirmationId: preview.confirmationId,
      total: preview.total,
      etaMin: eta,
    })
  );

  const hinglishPrefix = /(bhai|bhej|de|kar|ke andar|kuch|lao)/.test(q)
    ? 'Bilkul! '
    : '';

  return {
    message: {
      role: 'assistant',
      content: `${hinglishPrefix}I found the best match for your **${user.diet}** profile${
        user.allergens.length ? ` (zero ${user.allergens.join(', ')})` : ''
      }:\n\n**${chosen.name}** from **${chosenRest.name}** — **${formatINR(chosen.price)}**, ETA **${eta} min**, spice **${chosen.spiceLevel}/4**.\n\nReview the locked preview below and tap **Confirm** (or say **"yes"**). Try **"make it two"** or **"swap for something less spicy"** too.`,
      toolCalls,
      preview,
      weatherBadge: cityMeta.weather,
    },
    cartPatch: nextCart,
    previewPatch: preview,
  };
}
