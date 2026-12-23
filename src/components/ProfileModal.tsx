import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShieldCheck, MapPin, Copy, Check } from 'lucide-react';
import { ALL_ALLERGENS, CITIES } from '../data/seed';
import { useApp } from '../context/AppContext';
import type { Allergen, City, Diet } from '../types';

const DIETS: { id: Diet; label: string; desc: string }[] = [
  { id: 'veg', label: 'Vegetarian', desc: 'No meat, fish, or eggs' },
  { id: 'jain', label: 'Jain', desc: 'No onion, garlic, or root veg' },
  { id: 'eggetarian', label: 'Eggetarian', desc: 'Veg plus eggs' },
  { id: 'nonveg', label: 'Non-Veg', desc: 'Everything permitted' },
];

export const ProfileModal: React.FC = () => {
  const { user, updateUser, profileOpen, setProfileOpen, showToast } = useApp();
  const [copied, setCopied] = React.useState(false);

  const toggleAllergen = (id: Allergen) => {
    const exists = user.allergens.includes(id);
    updateUser({
      allergens: exists ? user.allergens.filter((a) => a !== id) : [...user.allergens, id],
    });
  };

  const copyToken = () => {
    navigator.clipboard?.writeText(user.bearerToken).catch(() => {});
    setCopied(true);
    showToast('Bearer token copied', 'ok');
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <AnimatePresence>
      {profileOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setProfileOpen(false)}
            className="absolute inset-0 bg-[#1A1714]/40 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18 }}
            className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-[#E8E2D8] shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Profile &amp; Hard Guardrails
                </div>
                <h2 className="font-editorial text-[28px] leading-tight text-[#1A1714] mt-0.5">
                  {user.name}
                </h2>
                <p className="text-[12.5px] text-[#847B70]">
                  Changes apply instantly across Explore, Genie chat, and MCP tool calls.
                </p>
              </div>
              <button
                onClick={() => setProfileOpen(false)}
                className="p-2 rounded-xl hover:bg-[#FAF8F4] text-[#6B645C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* City & Address */}
            <div className="space-y-2">
              <label className="text-[11.5px] font-semibold text-[#59524A] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                Delivery City &amp; Address
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CITIES.map((city) => (
                  <button
                    key={city}
                    onClick={() => updateUser({ city: city as City })}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-medium border transition-all ${
                      user.city === city
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-[#FAF8F4] text-[#59524A] border-[#E8E2D8] hover:border-[#CFC6B8]'
                    }`}
                  >
                    {city}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={user.address}
                onChange={(e) => updateUser({ address: e.target.value })}
                className="w-full px-3 py-2 text-[12.5px] rounded-xl bg-[#FAF8F4] border border-[#E8E2D8] focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            {/* Diet Selector */}
            <div className="space-y-2">
              <label className="text-[11.5px] font-semibold text-[#59524A]">
                Dietary Rule (enforced in code)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {DIETS.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => updateUser({ diet: d.id })}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      user.diet === d.id
                        ? 'bg-[#E8F1EC] border-[#1B4332]'
                        : 'bg-[#FAF8F4] border-[#E8E2D8] hover:border-[#CFC6B8]'
                    }`}
                  >
                    <div className="text-[13px] font-semibold text-[#1A1714]">{d.label}</div>
                    <div className="text-[11px] text-[#6B645C] mt-0.5">{d.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Allergens */}
            <div className="space-y-2">
              <label className="text-[11.5px] font-semibold text-[#59524A]">
                Blocked Allergens
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_ALLERGENS.map((a) => {
                  const active = user.allergens.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      onClick={() => toggleAllergen(a.id)}
                      className={`px-3 py-1.5 rounded-full text-[12px] font-medium border transition-all ${
                        active
                          ? 'bg-[#FBEAEA] text-[#A32A2A] border-[#E2B5B5]'
                          : 'bg-[#FAF8F4] text-[#59524A] border-[#E8E2D8] hover:border-[#CFC6B8]'
                      }`}
                    >
                      {active ? `No ${a.label}` : a.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Default Budget */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11.5px] font-semibold text-[#59524A]">
                  Default Order Budget
                </label>
                <span className="font-code text-[13px] font-semibold text-[#1B4332]">
                  ₹{user.defaultBudget.toLocaleString('en-IN')}
                </span>
              </div>
              <input
                type="range"
                min={150}
                max={3000}
                step={50}
                value={user.defaultBudget}
                onChange={(e) => updateUser({ defaultBudget: Number(e.target.value) })}
                className="w-full accent-[#1B4332]"
              />
              <div className="flex justify-between text-[10.5px] text-[#847B70] font-code">
                <span>₹150</span>
                <span>₹2,000 double-confirm gate</span>
                <span>₹3,000</span>
              </div>
            </div>

            {/* MCP Bearer Token */}
            <div className="p-3 rounded-xl bg-[#FAF8F4] border border-[#E8E2D8] space-y-1.5">
              <div className="text-[10.5px] font-code uppercase tracking-wider text-[#847B70]">
                User MCP Bearer Token
              </div>
              <div className="flex items-center justify-between gap-2">
                <code className="text-[11.5px] font-code text-[#1A1714] truncate">
                  {user.bearerToken}
                </code>
                <button
                  onClick={copyToken}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#E8E2D8] text-[11px] font-medium hover:bg-[#F2EEE7]"
                >
                  {copied ? <Check className="w-3 h-3 text-[#1B4332]" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
