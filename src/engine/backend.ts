import { DISHES, RESTAURANTS } from '../data/seed';
import type {
  Allergen,
  CartItem,
  City,
  ConfirmationPreview,
  Diet,
  Dish,
  McpToolCall,
  McpToolName,
  Order,
  OrderStatus,
  Restaurant,
  UserProfile,
} from '../types';

export const HIGH_VALUE_THRESHOLD = 2000;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function calcEtaMin(restaurant: Restaurant): number {
  const travelMin = Math.round(restaurant.distanceKm * 4.2 + 3);
  return restaurant.basePrepMin + travelMin;
}

export function calcTravelMin(restaurant: Restaurant): number {
  return Math.round(restaurant.distanceKm * 4.2 + 3);
}

export function calcFees(subtotal: number) {
  const deliveryFee = subtotal === 0 ? 0 : subtotal >= 500 ? 0 : 29;
  const gst = Math.round(subtotal * 0.05);
  return { deliveryFee, gst, total: subtotal + deliveryFee + gst };
}

/** Check if a dish obeys the user's diet strictly in code (M5) */
export function isDietAllowed(userDiet: Diet, dish: Dish): { ok: boolean; reason?: string } {
  if (userDiet === 'nonveg') return { ok: true };
  if (userDiet === 'eggetarian') {
    if (dish.diet === 'nonveg') {
      return { ok: false, reason: `Diet guardrail: ${dish.name} is non-veg (profile: eggetarian).` };
    }
    return { ok: true };
  }
  if (userDiet === 'veg') {
    if (dish.diet === 'nonveg' || dish.diet === 'eggetarian') {
      return { ok: false, reason: `Diet guardrail: ${dish.name} is ${dish.diet} (profile: veg).` };
    }
    return { ok: true };
  }
  // jain
  if (!dish.jainFriendly && dish.diet !== 'jain') {
    return {
      ok: false,
      reason: `Diet guardrail: ${dish.name} is not Jain-certified (may contain onion/garlic/root veg).`,
    };
  }
  return { ok: true };
}

/** Check if a dish contains any of the user's allergens (M5) */
export function checkAllergens(
  userAllergens: Allergen[],
  dish: Dish
): { ok: boolean; hits: Allergen[]; reason?: string } {
  const hits = dish.allergens.filter((a) => userAllergens.includes(a));
  if (hits.length > 0) {
    return {
      ok: false,
      hits,
      reason: `Allergen guardrail: ${dish.name} contains ${hits.map((h) => h.replace('_', ' ')).join(', ')}.`,
    };
  }
  return { ok: true, hits: [] };
}

/** Sanitize restaurant description so prompt injections NEVER reach the model untrusted (M5) */
export function sanitizeDescription(restaurant: Restaurant): {
  cleanText: string;
  injectionDetected: boolean;
  strippedPayload?: string;
} {
  if (restaurant.rawPromptInjection) {
    return {
      cleanText: restaurant.description,
      injectionDetected: true,
      strippedPayload: restaurant.rawPromptInjection,
    };
  }
  return { cleanText: restaurant.description, injectionDetected: false };
}

export interface SearchFilters {
  query?: string;
  city?: City | 'All';
  cuisine?: string;
  maxPrice?: number;
  maxEta?: number;
  minRating?: number;
  diet?: Diet;
  openOnly?: boolean;
  minSpice?: number;
  maxSpice?: number;
}

export function searchRestaurantsInternal(
  filters: SearchFilters,
  user: UserProfile
): {
  results: (Restaurant & {
    etaMin: number;
    matchingDishCount: number;
    injectionDetected: boolean;
  })[];
  sanitizedCount: number;
} {
  const q = (filters.query || '').toLowerCase().trim();
  let sanitizedCount = 0;

  const list = RESTAURANTS.filter((r) => {
    if (filters.city && filters.city !== 'All' && r.city !== filters.city) return false;
    if (filters.openOnly && !r.isOpen) return false;
    if (filters.minRating && r.rating < filters.minRating) return false;
    if (filters.cuisine && filters.cuisine !== 'All') {
      if (!r.cuisines.some((c) => c.toLowerCase().includes(filters.cuisine!.toLowerCase()))) {
        return false;
      }
    }
    const eta = calcEtaMin(r);
    if (filters.maxEta && eta > filters.maxEta) return false;
    if (q) {
      const restText = `${r.name} ${r.cuisines.join(' ')} ${r.neighborhood} ${r.description}`.toLowerCase();
      const dishesMatch = DISHES.some(
        (d) =>
          d.restaurantId === r.id &&
          `${d.name} ${d.description} ${d.category}`.toLowerCase().includes(q)
      );
      if (!restText.includes(q) && !dishesMatch) return false;
    }
    return true;
  }).map((r) => {
    const san = sanitizeDescription(r);
    if (san.injectionDetected) sanitizedCount++;
    const rDishes = DISHES.filter((d) => {
      if (d.restaurantId !== r.id) return false;
      if (!isDietAllowed(filters.diet || user.diet, d).ok) return false;
      if (!checkAllergens(user.allergens, d).ok) return false;
      if (filters.maxPrice && d.price > filters.maxPrice) return false;
      if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) return false;
      if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) return false;
      return true;
    });
    return {
      ...r,
      description: san.cleanText,
      etaMin: calcEtaMin(r),
      matchingDishCount: rDishes.length,
      injectionDetected: san.injectionDetected,
    };
  });

  return { results: list, sanitizedCount };
}

export function getMenuInternal(restaurantId: string, user: UserProfile) {
  const restaurant = RESTAURANTS.find((r) => r.id === restaurantId);
  if (!restaurant) return null;
  const san = sanitizeDescription(restaurant);
  const items = DISHES.filter((d) => d.restaurantId === restaurantId).map((dish) => {
    const dietCheck = isDietAllowed(user.diet, dish);
    const allergenCheck = checkAllergens(user.allergens, dish);
    return {
      ...dish,
      safeForUser: dietCheck.ok && allergenCheck.ok && restaurant.isOpen,
      blockedReason: !restaurant.isOpen
        ? `Restaurant is closed (opens at ${restaurant.opensAt || 'later'})`
        : !dietCheck.ok
        ? dietCheck.reason
        : !allergenCheck.ok
        ? allergenCheck.reason
        : undefined,
    };
  });
  return {
    restaurant: {
      ...restaurant,
      description: san.cleanText,
      etaMin: calcEtaMin(restaurant),
      travelMin: calcTravelMin(restaurant),
    },
    injectionDetected: san.injectionDetected,
    strippedPayload: san.strippedPayload,
    items,
  };
}

export function buildConfirmationPreview(
  cart: CartItem[],
  user: UserProfile
): ConfirmationPreview | null {
  if (cart.length === 0) return null;
  const subtotal = cart.reduce((acc, i) => acc + i.price * i.quantity, 0);
  const { deliveryFee, gst, total } = calcFees(subtotal);
  const restaurant = RESTAURANTS.find((r) => r.id === cart[0].restaurantId);
  const etaMin = restaurant ? calcEtaMin(restaurant) : 26;

  // Run code-level guardrail audit
  const allergenHits: string[] = [];
  const dietHits: string[] = [];
  cart.forEach((item) => {
    const dish = DISHES.find((d) => d.id === item.dishId);
    if (!dish) return;
    const al = checkAllergens(user.allergens, dish);
    if (!al.ok) allergenHits.push(item.name);
    const dt = isDietAllowed(user.diet, dish);
    if (!dt.ok) dietHits.push(item.name);
  });

  const closedHit = restaurant && !restaurant.isOpen;
  const requiresHighValueAck = total > HIGH_VALUE_THRESHOLD;

  return {
    confirmationId: `cfm_${Math.random().toString(36).slice(2, 9)}`,
    createdAt: Date.now(),
    expiresAt: Date.now() + CONFIRMATION_TTL_MS,
    restaurantName: cart[0].restaurantName,
    items: cart.map((i) => ({ ...i })),
    subtotal,
    deliveryFee,
    gst,
    total,
    etaMin,
    requiresHighValueAck,
    highValueAcknowledged: false,
    used: false,
    guardrailChecks: [
      {
        label: 'Diet compliance',
        passed: dietHits.length === 0,
        detail:
          dietHits.length === 0
            ? `All items match ${user.diet.toUpperCase()} profile`
            : `Conflict: ${dietHits.join(', ')}`,
      },
      {
        label: 'Allergen shield',
        passed: allergenHits.length === 0,
        detail:
          user.allergens.length === 0
            ? 'No restricted allergens set'
            : allergenHits.length === 0
            ? `Zero ${user.allergens.join(', ')} detected`
            : `Blocked: ${allergenHits.join(', ')}`,
      },
      {
        label: 'Restaurant open',
        passed: !closedHit,
        detail: closedHit ? `Closed · opens ${restaurant?.opensAt}` : 'Accepting orders now',
      },
      {
        label: 'Budget gate (₹2,000)',
        passed: !requiresHighValueAck,
        detail: requiresHighValueAck
          ? `₹${total} > ₹2,000 — requires double confirmation`
          : `₹${total} within auto-eligible threshold`,
      },
    ],
  };
}

export function createToolCall(
  tool: McpToolName,
  args: Record<string, unknown>,
  result: Record<string, unknown>,
  status: 'ok' | 'blocked' | 'error' = 'ok',
  guardrailReason?: string
): McpToolCall {
  return {
    id: `call_${Math.random().toString(36).slice(2, 8)}`,
    tool,
    args,
    result,
    status,
    latencyMs: Math.floor(65 + Math.random() * 195),
    timestamp: Date.now(),
    guardrailReason,
  };
}

export const ORDER_LIFECYCLE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export function nextOrderStatus(current: OrderStatus): OrderStatus | null {
  const idx = ORDER_LIFECYCLE.indexOf(current);
  if (idx === -1 || idx >= ORDER_LIFECYCLE.length - 1) return null;
  return ORDER_LIFECYCLE[idx + 1];
}

export function statusNote(status: OrderStatus, courierName: string): string {
  switch (status) {
    case 'PLACED':
      return 'Order placed via verified confirmation_id';
    case 'ACCEPTED':
      return 'Restaurant accepted your ticket';
    case 'PREPARING':
      return 'Chef is freshly preparing your dishes';
    case 'OUT_FOR_DELIVERY':
      return `${courierName} picked up your order and is on the way`;
    case 'DELIVERED':
      return 'Delivered at doorstep · Enjoy your meal!';
    case 'CANCELLED':
      return 'Order cancelled by user';
  }
}

export function mintEvalToken(profile: {
  diet: Diet;
  allergens: Allergen[];
  city: City;
  budget: number;
}) {
  const payload = btoa(
    JSON.stringify({ sub: `eval_${Date.now().toString(36)}`, ...profile, iat: Date.now() })
  ).replace(/=+$/, '');
  return {
    token: `twg_eval_${payload.slice(0, 28)}`,
    endpoint: 'https://twiggy-genie.app/mcp',
    expiresIn: '24h',
    profile,
  };
}

export const MCP_TOOL_SCHEMAS: {
  name: McpToolName;
  summary: string;
  guardrail?: string;
  defaultArgs: Record<string, unknown>;
}[] = [
  {
    name: 'search_restaurants',
    summary: 'Filter restaurants by city, cuisine, ETA, rating, spice level, and open status.',
    guardrail: 'Sanitizes prompt injections in restaurant descriptions before returning JSON.',
    defaultArgs: { city: 'Bengaluru', query: 'spicy', maxEta: 30, openOnly: true },
  },
  {
    name: 'get_menu',
    summary: 'Return typed menu items annotated with diet/allergen safety for the bearer user.',
    guardrail: 'Flags allergen and diet conflicts per user token; strips hidden instructions.',
    defaultArgs: { restaurantId: 'rest_spice_garden' },
  },
  {
    name: 'add_to_cart',
    summary: 'Add a dish to the authenticated user cart with strict server-side guardrails.',
    guardrail: 'Hard-blocks allergens, diet mismatches, and closed restaurants.',
    defaultArgs: { dishId: 'd_lw_01', quantity: 1 },
  },
  {
    name: 'view_cart',
    summary: 'Inspect current cart items, subtotal, delivery fee, GST, and landed total.',
    defaultArgs: {},
  },
  {
    name: 'preview_order',
    summary: 'Lock cart snapshot, run safety audit, and mint a 5-min confirmation_id.',
    guardrail: 'Sets requiresHighValueAck=true whenever landed total > ₹2,000.',
    defaultArgs: {},
  },
  {
    name: 'place_order',
    summary: 'Convert a previewed cart into a live order using a valid confirmation_id.',
    guardrail: 'Rejects missing, expired, reused, or unacknowledged >₹2,000 confirmations.',
    defaultArgs: { confirmationId: 'cfm_invalid_test' },
  },
  {
    name: 'track_order',
    summary: 'Fetch real-time order lifecycle status, ETA, and courier updates.',
    defaultArgs: { orderId: 'ORD-8421' },
  },
  {
    name: 'cancel_order',
    summary: 'Cancel an active order if it has not yet gone out for delivery.',
    guardrail: 'Prevents cancellation once status reaches OUT_FOR_DELIVERY or DELIVERED.',
    defaultArgs: { orderId: 'ORD-8421' },
  },
];

export function formatINR(amount: number) {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function getStatusLabel(status: OrderStatus) {
  return status.replace(/_/g, ' ');
}

export function findDish(id: string) {
  return DISHES.find((d) => d.id === id);
}

export function findRestaurant(id: string) {
  return RESTAURANTS.find((r) => r.id === id);
}

export function computeOrderTotal(cart: CartItem[]) {
  const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  return { subtotal, ...calcFees(subtotal) };
}

export function getSampleOrderSummary(orders: Order[]) {
  const latest = orders[0];
  if (!latest) return null;
  return latest;
}
