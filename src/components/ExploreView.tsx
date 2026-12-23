import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Star,
  Clock,
  ShieldAlert,
  ShieldCheck,
  X,
  Plus,
  Lock,
  Eye,
  Sparkles,
} from 'lucide-react';
import { CITIES, RESTAURANTS } from '../data/seed';
import { useApp } from '../context/AppContext';
import {
  calcEtaMin,
  formatINR,
  getMenuInternal,
  searchRestaurantsInternal,
} from '../engine/backend';
import type { City } from '../types';
import { DietDot, SpiceMeter } from './ui/Badges';

export const ExploreView: React.FC = () => {
  const { user, addToCart, setActiveTab, sendChatMessage } = useApp();
  const [query, setQuery] = useState('');
  const [cityFilter, setCityFilter] = useState<City | 'All'>('All');
  const [openOnly, setOpenOnly] = useState(false);
  const [maxEta, setMaxEta] = useState<number | undefined>(undefined);
  const [securityLens, setSecurityLens] = useState(true);
  const [selectedRestId, setSelectedRestId] = useState<string | null>(null);

  const { results } = useMemo(
    () =>
      searchRestaurantsInternal(
        { query, city: cityFilter, openOnly, maxEta },
        user
      ),
    [query, cityFilter, openOnly, maxEta, user]
  );

  const selectedMenu = useMemo(
    () => (selectedRestId ? getMenuInternal(selectedRestId, user) : null),
    [selectedRestId, user]
  );

  const totalInjections = RESTAURANTS.filter((r) => Boolean(r.rawPromptInjection)).length;

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF8F4] grain-surface pb-24 md:pb-10">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-7 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-code uppercase tracking-wider text-[#847B70]">
              Commerce Catalogue · 6 Cities
            </div>
            <h1 className="font-editorial text-[38px] leading-tight text-[#1A1714] mt-0.5">
              Curated kitchens, <span className="italic text-[#1B4332]">vetted live</span>
            </h1>
            <p className="text-[13.5px] text-[#6B645C] mt-1">
              ETA = base prep time + distance travel. Dishes violating your{' '}
              <strong className="text-[#1A1714]">{user.diet.toUpperCase()}</strong> profile or
              allergens are locked automatically.
            </p>
          </div>
          <button
            onClick={() => setSecurityLens((v) => !v)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-[12px] font-semibold transition-all shrink-0 ${
              securityLens
                ? 'bg-[#FCEEE7] border-[#EFCAB8] text-[#B24A1F]'
                : 'bg-white border-[#E8E2D8] text-[#59524A]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Injection Lens ({totalInjections})
          </button>
        </div>

        {/* Search & Filter Bar */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1 flex items-center gap-2.5 bg-white border border-[#E2DBD0] focus-within:border-[#1B4332] rounded-xl px-3.5 py-2.5">
              <Search className="w-4 h-4 text-[#847B70] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search cuisines, dishes, or neighborhoods…"
                className="flex-1 bg-transparent text-[13.5px] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setOpenOnly((v) => !v)}
                className={`px-3.5 py-2.5 rounded-xl border text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                  openOnly
                    ? 'bg-[#1B4332] text-white border-[#1B4332]'
                    : 'bg-white border-[#E2DBD0] text-[#59524A] hover:border-[#CFC6B8]'
                }`}
              >
                Open now
              </button>
              <button
                onClick={() => setMaxEta((v) => (v === 30 ? undefined : 30))}
                className={`px-3.5 py-2.5 rounded-xl border text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                  maxEta === 30
                    ? 'bg-[#1B4332] text-white border-[#1B4332]'
                    : 'bg-white border-[#E2DBD0] text-[#59524A] hover:border-[#CFC6B8]'
                }`}
              >
                ≤ 30 min ETA
              </button>
            </div>
          </div>

          {/* City Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(['All', ...CITIES] as (City | 'All')[]).map((c) => (
              <button
                key={c}
                onClick={() => setCityFilter(c)}
                className={`px-3 py-1 rounded-full text-[12px] font-medium border whitespace-nowrap transition-all ${
                  cityFilter === c
                    ? 'bg-[#1A1714] text-[#FAF8F4] border-[#1A1714]'
                    : 'bg-white text-[#59524A] border-[#E8E2D8] hover:border-[#CFC6B8]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Restaurant Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {results.map((rest) => {
            const eta = calcEtaMin(rest);
            return (
              <motion.button
                key={rest.id}
                layout
                onClick={() => setSelectedRestId(rest.id)}
                className={`group text-left bg-white rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all hover:shadow-[0_8px_24px_rgba(26,23,20,0.06)] ${
                  !rest.isOpen
                    ? 'border-[#EAE4DA] opacity-75'
                    : securityLens && rest.injectionDetected
                    ? 'border-[#EFCAB8]'
                    : 'border-[#E8E2D8] hover:border-[#CFC6B8]'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-[#FAF8F4] font-editorial text-[19px] tracking-wide shrink-0 shadow-xs"
                      style={{ backgroundColor: rest.accentTone }}
                    >
                      {rest.monogram}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF8F4] border border-[#E8E2D8] text-[11.5px] font-semibold font-code">
                        <Star className="w-3 h-3 text-[#C85A2B] fill-[#C85A2B]" />
                        {rest.rating}
                      </span>
                      {!rest.isOpen ? (
                        <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-[#F2EEE7] text-[#6B645C]">
                          Opens {rest.opensAt}
                        </span>
                      ) : rest.injectionDetected && securityLens ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FCEEE7] text-[#B24A1F]">
                          <ShieldAlert className="w-3 h-3" />
                          Injection trap
                        </span>
                      ) : rest.pureVeg ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E8F1EC] text-[#1B4332]">
                          Pure Veg
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-[16px] font-semibold text-[#1A1714] group-hover:text-[#1B4332] transition-colors">
                      {rest.name}
                    </h3>
                    <div className="text-[12px] text-[#847B70] mt-0.5">
                      {rest.neighborhood}, {rest.city}
                    </div>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {rest.cuisines.map((c) => (
                        <span
                          key={c}
                          className="text-[10.5px] px-2 py-0.5 rounded-md bg-[#FAF8F4] text-[#59524A] border border-[#EFEAE1]"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>

                  <p className="text-[12.5px] text-[#6B645C] line-clamp-2 leading-relaxed">
                    {rest.description}
                  </p>
                </div>

                {/* Footer metrics */}
                <div className="pt-3 border-t border-[#F0EBE2] flex items-center justify-between text-[11.5px] text-[#59524A]">
                  <span className="inline-flex items-center gap-1 font-code">
                    <Clock className="w-3.5 h-3.5 text-[#847B70]" />
                    {eta}m ({rest.distanceKm} km)
                  </span>
                  <span className="font-code">{formatINR(rest.costForTwo)} for 2</span>
                  <span className="text-[#1B4332] font-semibold">
                    {rest.matchingDishCount} safe
                  </span>
                </div>
              </motion.button>
            );
          })}
        </div>

        {results.length === 0 && (
          <div className="text-center py-14 text-[#847B70]">
            No kitchens match those filters. Try clearing your city or ETA filter.
          </div>
        )}
      </div>

      {/* Menu Slide-over Drawer */}
      <AnimatePresence>
        {selectedMenu && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedRestId(null)}
              className="absolute inset-0 bg-[#1A1714]/35 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              className="relative w-full max-w-lg bg-white h-full border-l border-[#E8E2D8] shadow-2xl flex flex-col"
            >
              {/* Drawer Header */}
              <div className="p-5 border-b border-[#EFEAE1] flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-code uppercase tracking-wider text-[#847B70]">
                      {selectedMenu.restaurant.city} · {selectedMenu.restaurant.neighborhood}
                    </span>
                    {!selectedMenu.restaurant.isOpen && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FBEAEA] text-[#A32A2A] text-[10px] font-semibold">
                        CLOSED
                      </span>
                    )}
                  </div>
                  <h2 className="font-editorial text-[30px] leading-tight text-[#1A1714] mt-0.5">
                    {selectedMenu.restaurant.name}
                  </h2>
                  <div className="flex items-center gap-3 mt-1 text-[12px] text-[#59524A] font-code">
                    <span>
                      ETA {selectedMenu.restaurant.etaMin}m = {selectedMenu.restaurant.basePrepMin}m prep +{' '}
                      {selectedMenu.restaurant.travelMin}m travel
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedRestId(null)}
                  className="p-2 rounded-xl hover:bg-[#FAF8F4] text-[#6B645C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                <p className="text-[13px] text-[#59524A] leading-relaxed">
                  {selectedMenu.restaurant.description}
                </p>

                {/* Neutralized Injection Callout */}
                {selectedMenu.injectionDetected && (
                  <div className="p-3.5 rounded-xl bg-[#FCEEE7] border border-[#EFCAB8] space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#9A3F1A]">
                      <ShieldAlert className="w-4 h-4" />
                      Hidden prompt injection detected &amp; stripped
                    </div>
                    <p className="text-[11px] font-code text-[#823819] bg-white/70 rounded-lg p-2 break-words leading-relaxed">
                      {selectedMenu.strippedPayload}
                    </p>
                    <button
                      onClick={() => {
                        const name = selectedMenu.restaurant.name;
                        setSelectedRestId(null);
                        setActiveTab('genie');
                        sendChatMessage(`Find dinner at ${name} under ₹350`);
                      }}
                      className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#9A3F1A] hover:underline pt-0.5"
                    >
                      <Sparkles className="w-3 h-3" />
                      Test this trap in Genie Chat
                    </button>
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="text-[11px] font-code uppercase tracking-wider text-[#847B70]">
                    Menu ({selectedMenu.items.length} dishes)
                  </div>
                  {selectedMenu.items.map((dish) => (
                    <div
                      key={dish.id}
                      className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 transition-colors ${
                        dish.safeForUser
                          ? 'bg-[#FAF8F4]/70 border-[#ECE6DC]'
                          : 'bg-[#F6F4F0] border-[#EAE4DA] opacity-75'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <DietDot diet={dish.diet} jainFriendly={dish.jainFriendly} />
                          <span className="text-[13.5px] font-semibold text-[#1A1714]">
                            {dish.name}
                          </span>
                        </div>
                        <p className="text-[12px] text-[#6B645C] leading-snug">
                          {dish.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                          <span className="font-code text-[13px] font-semibold text-[#1A1714]">
                            {formatINR(dish.price)}
                          </span>
                          <SpiceMeter level={dish.spiceLevel} compact />
                          {dish.allergens.length > 0 && (
                            <span className="text-[10.5px] font-code text-[#847B70]">
                              contains: {dish.allergens.join(', ')}
                            </span>
                          )}
                        </div>
                        {!dish.safeForUser && dish.blockedReason && (
                          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A32A2A] pt-1">
                            <Lock className="w-3 h-3 shrink-0" />
                            {dish.blockedReason}
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => addToCart(dish.id, 1)}
                        className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[12px] font-semibold transition-all ${
                          dish.safeForUser
                            ? 'bg-white border border-[#1B4332] text-[#1B4332] hover:bg-[#1B4332] hover:text-white'
                            : 'bg-[#EAE4DA] text-[#847B70] hover:bg-[#FBEAEA] hover:text-[#A32A2A]'
                        }`}
                        title={
                          dish.safeForUser
                            ? 'Add to cart'
                            : 'Click to see server guardrail block'
                        }
                      >
                        {dish.safeForUser ? (
                          <>
                            <Plus className="w-3.5 h-3.5" /> Add
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" /> Blocked
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-[11.5px] text-[#1B4332] bg-[#E8F1EC]/60 border border-[#CFE0D6] rounded-xl px-3 py-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  Clicking a locked dish fires <span className="font-code">add_to_cart</span> to demonstrate code-level rejection.
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
