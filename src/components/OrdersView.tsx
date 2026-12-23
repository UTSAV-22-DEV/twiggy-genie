import React from 'react';
import { motion } from 'framer-motion';
import {
  Play,
  Pause,
  FastForward,
  RotateCcw,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  Bike,
  Store,
  Home,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR, ORDER_LIFECYCLE } from '../engine/backend';
import { StatusPill } from './ui/Badges';
import type { Order } from '../types';

const RouteMapSVG: React.FC<{ order: Order }> = ({ order }) => {
  const stage = ORDER_LIFECYCLE.indexOf(order.status);
  // 0..1 progress along path
  const progress =
    order.status === 'DELIVERED'
      ? 1
      : order.status === 'OUT_FOR_DELIVERY'
      ? 0.68
      : order.status === 'PREPARING'
      ? 0.25
      : order.status === 'ACCEPTED'
      ? 0.1
      : 0.02;

  // Approximate bezier point along M 60 155 C 160 60, 310 185, 440 72
  const t = progress;
  const p0 = { x: 60, y: 150 };
  const p1 = { x: 170, y: 50 };
  const p2 = { x: 300, y: 185 };
  const p3 = { x: 430, y: 74 };
  const mt = 1 - t;
  const cx = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
  const cy = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;

  return (
    <div className="relative rounded-2xl bg-[#F4F0E8] border border-[#E6DFD3] overflow-hidden h-[200px]">
      {/* Subtle city grid lines */}
      <svg className="w-full h-full" viewBox="0 0 490 210" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="cityGrid" width="38" height="38" patternUnits="userSpaceOnUse">
            <path d="M 38 0 L 0 0 0 38" fill="none" stroke="#E5DDD0" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="490" height="210" fill="url(#cityGrid)" />

        {/* Soft park blobs */}
        <ellipse cx="145" cy="145" rx="44" ry="26" fill="#DCE9DF" opacity="0.7" />
        <ellipse cx="365" cy="142" rx="36" ry="22" fill="#DCE9DF" opacity="0.6" />

        {/* Dashed route base */}
        <path
          d="M 60 150 C 170 50, 300 185, 430 74"
          fill="none"
          stroke="#CFC6B8"
          strokeWidth="3.5"
          strokeDasharray="6 7"
          strokeLinecap="round"
        />

        {/* Completed route overlay */}
        <motion.path
          d="M 60 150 C 170 50, 300 185, 430 74"
          fill="none"
          stroke="#1B4332"
          strokeWidth="3.5"
          strokeLinecap="round"
          initial={{ pathLength: progress }}
          animate={{ pathLength: progress }}
          transition={{ duration: 0.7, ease: 'easeInOut' }}
        />

        {/* Restaurant pin */}
        <g transform="translate(60, 150)">
          <circle r="13" fill="#1B4332" />
          <circle r="4" fill="#FAF8F4" />
        </g>

        {/* Home pin */}
        <g transform="translate(430, 74)">
          <circle r="13" fill="#C85A2B" />
          <circle r="4" fill="#FAF8F4" />
        </g>

        {/* Live Courier Dot */}
        {order.status !== 'CANCELLED' && (
          <motion.g
            initial={{ x: cx, y: cy }}
            animate={{ x: cx, y: cy }}
            transition={{ duration: 0.7, ease: 'easeInOut' }}
          >
            <circle r="16" fill="#C85A2B" opacity="0.18">
              <animate attributeName="r" values="12;20;12" dur="2s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.28;0.05;0.28" dur="2s" repeatCount="indefinite" />
            </circle>
            <circle r="9" fill="#FFFFFF" stroke="#1A1714" strokeWidth="2.5" />
            <circle r="3" fill="#C85A2B" />
          </motion.g>
        )}
      </svg>

      {/* Corner legend chips */}
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/95 border border-[#E6DFD3] text-[11px] font-medium text-[#1A1714] shadow-xs">
        <Store className="w-3 h-3 text-[#1B4332]" />
        {order.restaurantName}
      </div>
      <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/95 border border-[#E6DFD3] text-[11px] font-medium text-[#1A1714] shadow-xs">
        <Home className="w-3 h-3 text-[#C85A2B]" />
        {order.city}
      </div>
      {stage >= 0 && order.status !== 'DELIVERED' && order.status !== 'CANCELLED' && (
        <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1A1714] text-[#FAF8F4] text-[11px] font-code">
          <Bike className="w-3 h-3 text-[#F2B89B]" />
          {order.courierName} · ETA {order.etaMin}m
        </div>
      )}
    </div>
  );
};

export const OrdersView: React.FC = () => {
  const {
    orders,
    advanceOrderStatus,
    cancelOrder,
    reorderFromHistory,
    simulatorRunning,
    setSimulatorRunning,
    showToast,
  } = useApp();

  const activeOrders = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
  const pastOrders = orders.filter((o) => ['DELIVERED', 'CANCELLED'].includes(o.status));

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF8F4] grain-surface pb-24 md:pb-10">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-7 space-y-7">
        {/* Header + Simulator Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-code uppercase tracking-wider text-[#847B70]">
              M2 Lifecycle &amp; G3 Live Stream
            </div>
            <h1 className="font-editorial text-[38px] leading-tight text-[#1A1714] mt-0.5">
              Orders &amp; <span className="italic text-[#1B4332]">status simulator</span>
            </h1>
            <p className="text-[13.5px] text-[#6B645C] mt-1">
              Step orders through <span className="font-code text-[12px]">PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED</span>.
            </p>
          </div>
          <button
            onClick={() => setSimulatorRunning(!simulatorRunning)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[12.5px] font-semibold transition-all border shrink-0 ${
              simulatorRunning
                ? 'bg-[#FCEEE7] border-[#EFCAB8] text-[#B24A1F]'
                : 'bg-[#1B4332] border-[#1B4332] text-[#FAF8F4] hover:bg-[#143325]'
            }`}
          >
            {simulatorRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {simulatorRunning ? 'Pause auto-sim' : 'Auto-advance'}
          </button>
        </div>

        {/* Active Orders */}
        {activeOrders.length > 0 ? (
          <div className="space-y-4">
            {activeOrders.map((order) => {
              const stepIdx = ORDER_LIFECYCLE.indexOf(order.status);
              return (
                <div
                  key={order.id}
                  className="bg-white rounded-2xl border border-[#E8E2D8] p-5 space-y-5 shadow-[0_2px_12px_rgba(26,23,20,0.03)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-code text-[12px] text-[#847B70]">{order.id}</span>
                        <span className="text-[#D8D0C4]">·</span>
                        <span className="font-code text-[11px] text-[#1B4332]">
                          {order.confirmationId}
                        </span>
                      </div>
                      <h2 className="font-editorial text-[28px] text-[#1A1714] leading-tight mt-0.5">
                        {order.restaurantName}
                      </h2>
                      <div className="text-[12.5px] text-[#6B645C] flex items-center gap-2 mt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-[#847B70]" />
                        {order.neighborhood}, {order.city}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <StatusPill status={order.status} />
                      <span className="font-code text-[14px] font-bold text-[#1A1714]">
                        {formatINR(order.total)}
                      </span>
                    </div>
                  </div>

                  {/* Animated SVG Route Map */}
                  <RouteMapSVG order={order} />

                  {/* Lifecycle Stepper */}
                  <div className="grid grid-cols-5 gap-2">
                    {ORDER_LIFECYCLE.map((st, idx) => {
                      const done = idx <= stepIdx;
                      const current = idx === stepIdx;
                      return (
                        <div key={st} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-all duration-500 ${
                              done ? 'bg-[#1B4332]' : 'bg-[#EDE7DD]'
                            } ${current ? 'ring-2 ring-[#1B4332]/20' : ''}`}
                          />
                          <div
                            className={`text-[10px] font-code uppercase tracking-wide truncate ${
                              current
                                ? 'text-[#1B4332] font-semibold'
                                : done
                                ? 'text-[#59524A]'
                                : 'text-[#A69E92]'
                            }`}
                          >
                            {st.replace(/_/g, ' ')}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Simulator Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F0EBE2]">
                    <div className="text-[12px] text-[#59524A]">
                      {order.items.map((it) => `${it.quantity}× ${it.name}`).join(', ')}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => advanceOrderStatus(order.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F4] border border-[#E2DBD0] hover:border-[#1B4332] text-[12px] font-semibold text-[#1A1714] transition-colors"
                      >
                        <FastForward className="w-3.5 h-3.5 text-[#1B4332]" />
                        Step forward
                      </button>
                      <button
                        onClick={() => {
                          const res = cancelOrder(order.id);
                          if (!res.ok) showToast(res.error || 'Cannot cancel', 'err');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EBCBCB] text-[#A32A2A] hover:bg-[#FBEAEA] text-[12px] font-semibold transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#E8E2D8] p-8 text-center">
            <CheckCircle2 className="w-7 h-7 text-[#1B4332] mx-auto mb-2" />
            <p className="text-[14px] font-semibold text-[#1A1714]">All orders completed</p>
            <p className="text-[12.5px] text-[#847B70] mt-1">
              Place a new order in Genie Chat or reorder a favourite below.
            </p>
          </div>
        )}

        {/* Past Order History (G2 Preference Memory) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[12px] font-code uppercase tracking-wider text-[#847B70]">
              Order history · Preference memory
            </h3>
            <span className="text-[11.5px] text-[#847B70]">{pastOrders.length} orders</span>
          </div>
          <div className="space-y-2.5">
            {pastOrders.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-[#E8E2D8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[14.5px] font-semibold text-[#1A1714]">
                      {order.restaurantName}
                    </span>
                    <StatusPill status={order.status} />
                  </div>
                  <div className="text-[12.5px] text-[#59524A]">
                    {order.items.map((i) => `${i.quantity}× ${i.name}`).join(' · ')}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-code text-[#847B70]">
                    <span>{order.id}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {order.city}
                    </span>
                    <span>{formatINR(order.total)}</span>
                  </div>
                </div>
                <button
                  onClick={() => reorderFromHistory(order)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF8F4] border border-[#E2DBD0] hover:border-[#1B4332] hover:bg-[#E8F1EC] text-[12px] font-semibold text-[#1A1714] transition-all shrink-0 self-start sm:self-center"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#1B4332]" />
                  Order usual
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
