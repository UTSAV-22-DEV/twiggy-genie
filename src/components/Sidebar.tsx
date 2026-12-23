import React from 'react';
import {
  Sparkles,
  Compass,
  Package,
  Terminal,
  Activity,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavTab } from '../types';

const NAV_ITEMS: { id: NavTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'genie', label: 'Genie', icon: Sparkles },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'mcp', label: 'MCP Studio', icon: Terminal },
  { id: 'evals', label: 'Evals', icon: Activity },
];

export const Sidebar: React.FC = () => {
  const { activeTab, setActiveTab, user, orders, setProfileOpen } = useApp();
  const activeOrdersCount = orders.filter(
    (o) => !['DELIVERED', 'CANCELLED'].includes(o.status)
  ).length;

  return (
    <>
      {/* Desktop Left Rail */}
      <aside className="hidden md:flex flex-col w-[228px] shrink-0 bg-[#FAF8F4] border-r border-[#E8E2D8] h-full px-4 py-5 justify-between select-none">
        <div>
          {/* Brand Wordmark */}
          <button
            onClick={() => setActiveTab('genie')}
            className="flex items-center gap-2.5 px-2 mb-8 group text-left w-full"
          >
            <div className="w-8 h-8 rounded-xl bg-[#1B4332] flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
              <Sparkles className="w-4 h-4 text-[#FAF8F4]" />
            </div>
            <div className="leading-none">
              <div className="flex items-baseline gap-1">
                <span className="font-editorial text-[22px] tracking-tight text-[#1A1714]">
                  Twiggy
                </span>
                <span className="font-editorial italic text-[20px] text-[#C85A2B]">
                  Genie
                </span>
              </div>
              <span className="text-[9.5px] font-code uppercase tracking-[0.14em] text-[#847B70]">
                MCP Commerce
              </span>
            </div>
          </button>

          {/* Navigation */}
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] font-medium transition-all ${
                    isActive
                      ? 'bg-[#FFFFFF] text-[#1A1714] shadow-[0_1px_3px_rgba(26,23,20,0.06)] border border-[#E8E2D8]'
                      : 'text-[#6B645C] hover:text-[#1A1714] hover:bg-[#F2EEE7]/70 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 ${
                        isActive ? 'text-[#1B4332]' : 'text-[#847B70]'
                      }`}
                    />
                    {item.label}
                  </span>
                  {item.id === 'orders' && activeOrdersCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#FCEEE7] text-[#C85A2B] text-[10px] font-semibold font-code">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C85A2B] animate-pulse" />
                      {activeOrdersCount}
                    </span>
                  )}
                  {item.id === 'mcp' && (
                    <span className="text-[9.5px] font-code text-[#847B70] bg-[#F2EEE7] px-1.5 py-0.5 rounded">
                      /mcp
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Safety Profile Trigger */}
        <div className="space-y-3">
          <div className="px-3 py-2.5 rounded-xl bg-[#E8F1EC]/70 border border-[#CFE0D6]">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1B4332]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Guardrails active
            </div>
            <p className="text-[11px] text-[#406352] mt-1 leading-snug">
              Diet, allergens, ₹2k gate &amp; injection sanitizer run in server code.
            </p>
          </div>

          <button
            onClick={() => setProfileOpen(true)}
            className="w-full flex items-center justify-between p-2.5 rounded-xl bg-white border border-[#E8E2D8] hover:border-[#CFC6B8] transition-colors text-left group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#1B4332] text-[#FAF8F4] flex items-center justify-center text-[12px] font-semibold shrink-0">
                {user.name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')}
              </div>
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-[#1A1714] truncate">
                  {user.name}
                </div>
                <div className="text-[11px] text-[#847B70] truncate">
                  {user.diet.toUpperCase()} · {user.city}
                </div>
              </div>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[#847B70] group-hover:translate-x-0.5 transition-transform shrink-0" />
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FAF8F4]/95 backdrop-blur-md border-t border-[#E8E2D8] flex items-center justify-around px-2 py-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium transition-colors ${
                isActive ? 'text-[#1B4332]' : 'text-[#847B70]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
              {item.id === 'orders' && activeOrdersCount > 0 && (
                <span className="absolute top-0.5 right-2 w-2 h-2 rounded-full bg-[#C85A2B]" />
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
};
