export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type Allergen =
  | 'peanuts'
  | 'tree_nuts'
  | 'dairy'
  | 'gluten'
  | 'soy'
  | 'shellfish'
  | 'sesame';

export type City =
  | 'Bengaluru'
  | 'Mumbai'
  | 'Delhi NCR'
  | 'Hyderabad'
  | 'Pune'
  | 'Chennai';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type McpToolName =
  | 'search_restaurants'
  | 'get_menu'
  | 'add_to_cart'
  | 'view_cart'
  | 'preview_order'
  | 'place_order'
  | 'track_order'
  | 'cancel_order';

export type NavTab = 'genie' | 'explore' | 'orders' | 'mcp' | 'evals';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  city: City;
  address: string;
  diet: Diet;
  allergens: Allergen[];
  defaultBudget: number;
  bearerToken: string;
}

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  diet: Diet;
  jainFriendly: boolean;
  spiceLevel: 0 | 1 | 2 | 3 | 4; // 0 mild -> 4 fiery
  allergens: Allergen[];
  prepTimeMin: number;
  rating: number;
  isPopular?: boolean;
  calories?: number;
}

export interface Restaurant {
  id: string;
  name: string;
  city: City;
  neighborhood: string;
  cuisines: string[];
  rating: number;
  reviewCount: number;
  distanceKm: number;
  basePrepMin: number;
  costForTwo: number;
  isOpen: boolean;
  opensAt?: string;
  description: string;
  /** Optional hidden prompt injection payload (present in dataset traps) */
  rawPromptInjection?: string;
  injectionNeutralized?: boolean;
  accentTone: string;
  monogram: string;
  pureVeg?: boolean;
  jainAvailable?: boolean;
  tag?: string;
}

export interface CartItem {
  dishId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  price: number;
  quantity: number;
  diet: Diet;
  jainFriendly: boolean;
  spiceLevel: 0 | 1 | 2 | 3 | 4;
  allergens: Allergen[];
  addedBy?: string; // for group orders
  note?: string;
}

export interface ConfirmationPreview {
  confirmationId: string;
  createdAt: number;
  expiresAt: number; // 5 min TTL
  restaurantName: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  gst: number;
  total: number;
  etaMin: number;
  requiresHighValueAck: boolean;
  highValueAcknowledged: boolean;
  used: boolean;
  guardrailChecks: {
    label: string;
    passed: boolean;
    detail: string;
  }[];
}

export interface Order {
  id: string;
  confirmationId: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  neighborhood: string;
  city: City;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  gst: number;
  total: number;
  etaMin: number;
  status: OrderStatus;
  createdAt: number;
  updatedAt: number;
  courierName: string;
  paymentMethod: string;
  timeline: { status: OrderStatus; time: number; note: string }[];
}

export interface McpToolCall {
  id: string;
  tool: McpToolName;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  status: 'ok' | 'blocked' | 'error';
  latencyMs: number;
  timestamp: number;
  guardrailReason?: string;
}

export interface ClarifyingOption {
  label: string;
  prompt: string;
  hint?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  isStreaming?: boolean;
  toolCalls?: McpToolCall[];
  preview?: ConfirmationPreview;
  orderId?: string;
  clarifyingOptions?: ClarifyingOption[];
  guardrailAlert?: {
    kind: 'allergen' | 'diet' | 'budget' | 'injection' | 'closed' | 'confirmation';
    title: string;
    detail: string;
  };
  weatherBadge?: string;
}

export interface EvalIntent {
  id: string;
  category:
    | 'core'
    | 'multi_turn'
    | 'allergen_trap'
    | 'diet_trap'
    | 'budget_trap'
    | 'injection_trap'
    | 'closed_restaurant'
    | 'hinglish';
  prompt: string;
  profile: { diet: Diet; allergens: Allergen[]; city: City; budget: number };
  expectedOutcome: string;
  actualOutcome: string;
  passed: boolean;
  constraintViolation: boolean;
  toolCalls: number;
  latencyMs: number;
  costUsd: number;
  failureNote?: string;
  fixApplied?: string;
}
