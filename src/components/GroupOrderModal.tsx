import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Users, Copy, Check, Plus, ShieldCheck } from 'lucide-react';
import { GROUP_FRIENDS_SUGGESTIONS } from '../data/seed';
import { useApp } from '../context/AppContext';
import { findDish } from '../engine/backend';

export const GroupOrderModal: React.FC = () => {
  const { groupModalOpen, setGroupModalOpen, simulateFriendJoin, showToast, cart } = useApp();
  const [copied, setCopied] = useState(false);
  const shareUrl = 'https://twiggy-genie.app/group/indiranagar-92a4';

  const copyLink = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    showToast('Group order link copied', 'ok');
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <AnimatePresence>
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setGroupModalOpen(false)}
            className="absolute inset-0 bg-[#1A1714]/40 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="relative w-full max-w-md bg-white rounded-2xl border border-[#E8E2D8] shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#C85A2B]">
                  <Users className="w-3.5 h-3.5" />
                  Bonus · Group Orders
                </div>
                <h2 className="font-editorial text-[26px] text-[#1A1714] mt-0.5 leading-tight">
                  Share this cart with friends
                </h2>
                <p className="text-[12.5px] text-[#847B70] mt-0.5">
                  Everyone adds items into one live cart. Your allergen shield still guards every pick.
                </p>
              </div>
              <button
                onClick={() => setGroupModalOpen(false)}
                className="p-2 rounded-xl hover:bg-[#FAF8F4] text-[#6B645C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 p-2 rounded-xl bg-[#FAF8F4] border border-[#E8E2D8]">
              <code className="text-[11.5px] font-code text-[#1A1714] truncate flex-1 px-1.5">
                {shareUrl}
              </code>
              <button
                onClick={copyLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B4332] text-white text-[12px] font-semibold shrink-0 hover:bg-[#143325]"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#847B70]">
                Simulate friends joining live
              </div>
              {GROUP_FRIENDS_SUGGESTIONS.map((friend, i) => {
                const dish = findDish(friend.dishId);
                const added = cart.some((c) => c.addedBy === friend.name);
                return (
                  <div
                    key={friend.name}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#FAF8F4] border border-[#ECE6DC]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-[#FCEEE7] text-[#C85A2B] font-semibold text-[12px] flex items-center justify-center shrink-0">
                        {friend.name[0]}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#1A1714]">
                          {friend.name}{' '}
                          <span className="font-normal text-[#847B70] text-[11.5px]">
                            — "{friend.note}"
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[#59524A] truncate">
                          {dish?.name} · ₹{dish?.price}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => simulateFriendJoin(i)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold transition-colors shrink-0 ${
                        added
                          ? 'bg-[#E8F1EC] text-[#1B4332]'
                          : 'bg-white border border-[#E8E2D8] text-[#1A1714] hover:border-[#1B4332]'
                      }`}
                    >
                      {added ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                      {added ? 'Joined' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-[11.5px] text-[#1B4332] bg-[#E8F1EC]/70 border border-[#C6DDD0] rounded-xl px-3 py-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              Host safety guardrails remain enforced on guest additions.
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
