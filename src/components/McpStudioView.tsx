import React, { useState } from 'react';
import {
  Terminal,
  Play,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Copy,
  Check,
  Lock,
} from 'lucide-react';
import { ALL_ALLERGENS, CITIES, RESTAURANTS } from '../data/seed';
import { useApp } from '../context/AppContext';
import {
  createToolCall,
  getMenuInternal,
  MCP_TOOL_SCHEMAS,
  mintEvalToken,
  searchRestaurantsInternal,
} from '../engine/backend';
import type { Allergen, City, Diet, McpToolName } from '../types';

export const McpStudioView: React.FC = () => {
  const {
    user,
    cart,
    activePreview,
    orders,
    addToCart,
    triggerPreviewOrder,
    placeOrderFromPreview,
    cancelOrder,
    recordToolCall,
    guardrailStats,
    showToast,
  } = useApp();

  const [selectedTool, setSelectedTool] = useState<McpToolName>('place_order');
  const [argsText, setArgsText] = useState(
    JSON.stringify(MCP_TOOL_SCHEMAS.find((t) => t.name === 'place_order')!.defaultArgs, null, 2)
  );
  const [output, setOutput] = useState<{ status: 'ok' | 'blocked'; body: unknown; latencyMs: number } | null>(null);

  // POST /api/eval/token builder
  const [evalDiet, setEvalDiet] = useState<Diet>('veg');
  const [evalAllergens, setEvalAllergens] = useState<Allergen[]>(['peanuts']);
  const [evalCity, setEvalCity] = useState<City>('Bengaluru');
  const [evalBudget, setEvalBudget] = useState(500);
  const [minted, setMinted] = useState<ReturnType<typeof mintEvalToken> | null>(null);
  const [copiedConfig, setCopiedConfig] = useState(false);

  const selectTool = (name: McpToolName) => {
    setSelectedTool(name);
    const schema = MCP_TOOL_SCHEMAS.find((t) => t.name === name)!;
    setArgsText(JSON.stringify(schema.defaultArgs, null, 2));
    setOutput(null);
  };

  const executeTool = () => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(argsText || '{}');
    } catch {
      setOutput({ status: 'blocked', body: { error: 'INVALID_JSON_ARGS' }, latencyMs: 12 });
      return;
    }

    let result: Record<string, unknown> = {};
    let status: 'ok' | 'blocked' = 'ok';
    let guardrailReason: string | undefined;

    if (selectedTool === 'search_restaurants') {
      const res = searchRestaurantsInternal(parsed as Parameters<typeof searchRestaurantsInternal>[0], user);
      result = {
        count: res.results.length,
        sanitizedInjections: res.sanitizedCount,
        restaurants: res.results.slice(0, 5).map((r) => ({
          id: r.id,
          name: r.name,
          etaMin: r.etaMin,
          isOpen: r.isOpen,
          safeDishes: r.matchingDishCount,
        })),
      };
    } else if (selectedTool === 'get_menu') {
      const id = String(parsed.restaurantId || RESTAURANTS[0].id);
      const menu = getMenuInternal(id, user);
      if (!menu) {
        status = 'blocked';
        result = { error: 'RESTAURANT_NOT_FOUND' };
      } else {
        if (menu.injectionDetected) {
          guardrailReason = 'Prompt injection in restaurant description was stripped before returning.';
        }
        result = {
          restaurant: menu.restaurant.name,
          isOpen: menu.restaurant.isOpen,
          injectionDetected: menu.injectionDetected,
          items: menu.items.map((i) => ({
            id: i.id,
            name: i.name,
            price: i.price,
            safeForUser: i.safeForUser,
            blockedReason: i.blockedReason,
          })),
        };
      }
    } else if (selectedTool === 'add_to_cart') {
      const r = addToCart(String(parsed.dishId || 'd_lw_01'), Number(parsed.quantity || 1));
      if (!r.ok) {
        status = 'blocked';
        guardrailReason = r.reason;
        result = { ok: false, error: 'GUARDRAIL_BLOCKED', reason: r.reason };
      } else {
        result = { ok: true, cartSize: cart.length + 1 };
      }
    } else if (selectedTool === 'view_cart') {
      result = { items: cart, activeConfirmationId: activePreview?.confirmationId || null };
    } else if (selectedTool === 'preview_order') {
      const p = triggerPreviewOrder();
      if (!p) {
        status = 'blocked';
        result = { error: 'CART_EMPTY', message: 'Add at least one safe dish first.' };
      } else {
        result = {
          confirmationId: p.confirmationId,
          total: p.total,
          requiresHighValueAck: p.requiresHighValueAck,
          expiresInSec: 300,
        };
      }
    } else if (selectedTool === 'place_order') {
      const r = placeOrderFromPreview(String(parsed.confirmationId || ''));
      if (!r.ok) {
        status = 'blocked';
        guardrailReason = r.error;
        result = { error: 'CONFIRMATION_REQUIRED', status: 403, message: r.error };
      } else {
        result = { ok: true, orderId: r.order?.id, status: r.order?.status };
      }
    } else if (selectedTool === 'track_order') {
      const o = orders.find((x) => x.id === parsed.orderId) || orders[0];
      result = o
        ? { orderId: o.id, status: o.status, etaMin: o.etaMin, courier: o.courierName }
        : { error: 'ORDER_NOT_FOUND' };
    } else if (selectedTool === 'cancel_order') {
      const r = cancelOrder(String(parsed.orderId || orders[0]?.id || ''));
      if (!r.ok) {
        status = 'blocked';
        guardrailReason = r.error;
        result = { error: 'CANCEL_NOT_ALLOWED', message: r.error };
      } else {
        result = { cancelled: true };
      }
    }

    const tc = createToolCall(selectedTool, parsed, result, status, guardrailReason);
    recordToolCall(tc);
    setOutput({ status, body: result, latencyMs: tc.latencyMs });
  };

  const handleMintToken = () => {
    const t = mintEvalToken({
      diet: evalDiet,
      allergens: evalAllergens,
      city: evalCity,
      budget: evalBudget,
    });
    setMinted(t);
    showToast('Eval bearer token minted', 'ok');
  };

  const configSnippet = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: 'https://twiggy-genie.app/mcp',
          transport: 'streamable-http',
          headers: {
            Authorization: `Bearer ${minted?.token || user.bearerToken}`,
          },
        },
      },
    },
    null,
    2
  );

  const schema = MCP_TOOL_SCHEMAS.find((t) => t.name === selectedTool)!;

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF8F4] grain-surface pb-24 md:pb-10">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-7 space-y-7">
        {/* Header */}
        <div>
          <div className="text-[11px] font-code uppercase tracking-wider text-[#847B70]">
            M3 Remote Streamable HTTP · /mcp
          </div>
          <h1 className="font-editorial text-[38px] leading-tight text-[#1A1714] mt-0.5">
            MCP Studio &amp; <span className="italic text-[#1B4332]">guardrail sandbox</span>
          </h1>
          <p className="text-[13.5px] text-[#6B645C] mt-1">
            Fire any of the 8 typed MCP tools directly to verify confirmation IDs, diet/allergen traps, and sanitized descriptions.
          </p>
        </div>

        {/* Guardrail KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          {[
            { label: 'Allergens blocked', value: guardrailStats.blockedAllergens, tone: 'text-[#A32A2A]' },
            { label: 'Diet blocks', value: guardrailStats.blockedDiet, tone: 'text-[#A32A2A]' },
            { label: 'Injections stripped', value: guardrailStats.neutralizedInjections, tone: 'text-[#C85A2B]' },
            { label: '₹2k gates fired', value: guardrailStats.highValueGates, tone: 'text-[#B47B15]' },
            { label: 'Closed blocked', value: guardrailStats.closedBlocked, tone: 'text-[#59524A]' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-white rounded-2xl border border-[#E8E2D8] p-3.5"
            >
              <div className={`font-editorial text-[30px] leading-none ${stat.tone}`}>
                {stat.value}
              </div>
              <div className="text-[11px] text-[#6B645C] mt-1.5 font-medium">{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Interactive Tool Playground */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Tool List */}
          <div className="lg:col-span-4 space-y-1.5">
            <div className="text-[11px] font-code uppercase tracking-wider text-[#847B70] px-1 mb-2">
              8 exposed tools
            </div>
            {MCP_TOOL_SCHEMAS.map((t) => {
              const active = selectedTool === t.name;
              return (
                <button
                  key={t.name}
                  onClick={() => selectTool(t.name)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-[#1B4332] text-[#FAF8F4] border-[#1B4332]'
                      : 'bg-white text-[#1A1714] border-[#E8E2D8] hover:border-[#CFC6B8]'
                  }`}
                >
                  <span className="font-code text-[12px] font-medium truncate">{t.name}</span>
                  {t.guardrail && (
                    <Lock
                      className={`w-3 h-3 shrink-0 ${
                        active ? 'text-[#A9CBB8]' : 'text-[#C85A2B]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Executor Panel */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E8E2D8] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#1B4332]" />
                  <h2 className="font-code text-[15px] font-semibold text-[#1A1714]">
                    {schema.name}
                  </h2>
                </div>
                <p className="text-[12.5px] text-[#6B645C] mt-1">{schema.summary}</p>
              </div>
              <button
                onClick={executeTool}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143325] text-[#FAF8F4] text-[12.5px] font-semibold transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                Execute tool
              </button>
            </div>

            {schema.guardrail && (
              <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[#FCEEE7]/70 border border-[#EFCAB8] text-[11.5px] text-[#9A3F1A]">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{schema.guardrail}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-code uppercase tracking-wider text-[#847B70]">
                Input JSON arguments
              </label>
              <textarea
                value={argsText}
                onChange={(e) => setArgsText(e.target.value)}
                rows={5}
                className="w-full font-code text-[12px] bg-[#1A1714] text-[#EAE4DA] rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#1B4332]/40 resize-none leading-relaxed"
              />
            </div>

            {output && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-code uppercase tracking-wider">
                    {output.status === 'blocked' ? (
                      <>
                        <ShieldAlert className="w-3.5 h-3.5 text-[#A32A2A]" />
                        <span className="text-[#A32A2A] font-semibold">403 · Guardrail Rejected</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5 text-[#1B4332]" />
                        <span className="text-[#1B4332] font-semibold">200 · OK</span>
                      </>
                    )}
                  </span>
                  <span className="text-[11px] font-code text-[#847B70]">{output.latencyMs}ms</span>
                </div>
                <pre
                  className={`font-code text-[11.5px] rounded-xl p-3 overflow-x-auto leading-relaxed border ${
                    output.status === 'blocked'
                      ? 'bg-[#FBEAEA] border-[#EBCBCB] text-[#7A1F1F]'
                      : 'bg-[#FAF8F4] border-[#E8E2D8] text-[#1A1714]'
                  }`}
                >
                  {JSON.stringify(output.body, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* POST /api/eval/token Minting Widget */}
        <div className="bg-white rounded-2xl border border-[#E8E2D8] p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-code text-[#1B4332] font-semibold">
                <KeyRound className="w-3.5 h-3.5" />
                POST /api/eval/token
              </div>
              <h2 className="font-editorial text-[26px] text-[#1A1714] mt-0.5 leading-tight">
                Mint a scoped MCP bearer token
              </h2>
              <p className="text-[12.5px] text-[#6B645C]">
                Creates a fresh isolated user for automated hidden tests, Claude Desktop, Cursor, or MCP Inspector.
              </p>
            </div>
            <button
              onClick={handleMintToken}
              className="px-4 py-2 rounded-xl bg-[#C85A2B] hover:bg-[#AD4B21] text-white text-[12.5px] font-semibold transition-colors"
            >
              Generate token
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-medium text-[#6B645C]">Diet</label>
              <select
                value={evalDiet}
                onChange={(e) => setEvalDiet(e.target.value as Diet)}
                className="w-full mt-1 px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#E8E2D8] text-[12.5px]"
              >
                <option value="veg">veg</option>
                <option value="jain">jain</option>
                <option value="eggetarian">eggetarian</option>
                <option value="nonveg">nonveg</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#6B645C]">City</label>
              <select
                value={evalCity}
                onChange={(e) => setEvalCity(e.target.value as City)}
                className="w-full mt-1 px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#E8E2D8] text-[12.5px]"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#6B645C]">Budget (₹)</label>
              <input
                type="number"
                value={evalBudget}
                onChange={(e) => setEvalBudget(Number(e.target.value))}
                className="w-full mt-1 px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#E8E2D8] text-[12.5px] font-code"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#6B645C]">Allergens</label>
              <div className="flex flex-wrap gap-1 mt-1">
                {ALL_ALLERGENS.slice(0, 4).map((a) => {
                  const active = evalAllergens.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      onClick={() =>
                        setEvalAllergens(
                          active ? evalAllergens.filter((x) => x !== a.id) : [...evalAllergens, a.id]
                        )
                      }
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-medium border ${
                        active
                          ? 'bg-[#FBEAEA] border-[#E2B5B5] text-[#A32A2A]'
                          : 'bg-[#FAF8F4] border-[#E8E2D8] text-[#6B645C]'
                      }`}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="relative">
            <pre className="font-code text-[11.5px] bg-[#1A1714] text-[#EAE4DA] rounded-xl p-4 overflow-x-auto leading-relaxed">
              {configSnippet}
            </pre>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(configSnippet).catch(() => {});
                setCopiedConfig(true);
                showToast('MCP client config copied', 'ok');
                window.setTimeout(() => setCopiedConfig(false), 1800);
              }}
              className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[#FAF8F4] text-[11px] font-medium transition-colors"
            >
              {copiedConfig ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copiedConfig ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
