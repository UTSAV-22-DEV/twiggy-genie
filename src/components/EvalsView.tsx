import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, CheckCircle2, XCircle, ShieldCheck, Wrench, Clock, Coins, ChevronDown } from 'lucide-react';
import { EVAL_INTENTS } from '../data/seed';
import type { EvalIntent } from '../types';

const CATEGORY_LABELS: Record<string, string> = {
  all: 'All (30)',
  passed: 'Passed',
  failed: 'Failed (Honest)',
  allergen_trap: 'Allergen traps',
  diet_trap: 'Diet traps',
  budget_trap: 'Budget traps',
  injection_trap: 'Injection traps',
  hinglish: 'Hinglish',
};

export const EvalsView: React.FC = () => {
  const [filter, setFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>('EV-17');
  const [running, setRunning] = useState(false);
  const [completedCount, setCompletedCount] = useState(EVAL_INTENTS.length);

  const runSuite = () => {
    if (running) return;
    setRunning(true);
    setCompletedCount(0);
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setCompletedCount(i);
      if (i >= EVAL_INTENTS.length) {
        window.clearInterval(id);
        setRunning(false);
      }
    }, 90);
  };

  const visibleSlice = EVAL_INTENTS.slice(0, completedCount);
  const passedCount = visibleSlice.filter((e) => e.passed).length;
  const violationCount = visibleSlice.filter((e) => e.constraintViolation).length;
  const avgTools = visibleSlice.length
    ? (visibleSlice.reduce((s, e) => s + e.toolCalls, 0) / visibleSlice.length).toFixed(1)
    : '0.0';
  const avgLatency = visibleSlice.length
    ? Math.round(visibleSlice.reduce((s, e) => s + e.latencyMs, 0) / visibleSlice.length)
    : 0;
  const avgCost = visibleSlice.length
    ? (visibleSlice.reduce((s, e) => s + e.costUsd, 0) / visibleSlice.length).toFixed(4)
    : '0.0000';
  const successRate = visibleSlice.length
    ? ((passedCount / visibleSlice.length) * 100).toFixed(1)
    : '0.0';

  const filtered = useMemo(() => {
    return EVAL_INTENTS.filter((item) => {
      if (filter === 'all') return true;
      if (filter === 'passed') return item.passed;
      if (filter === 'failed') return !item.passed;
      return item.category === filter;
    });
  }, [filter]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF8F4] grain-surface pb-24 md:pb-10">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-7 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-code uppercase tracking-wider text-[#847B70]">
              M6 Reproducible Evaluation Suite
            </div>
            <h1 className="font-editorial text-[38px] leading-tight text-[#1A1714] mt-0.5">
              Honest evals, <span className="italic text-[#1B4332]">zero violations</span>
            </h1>
            <p className="text-[13.5px] text-[#6B645C] mt-1">
              30 end-to-end intents including allergen traps, diet traps, budget gates, and prompt injections.
            </p>
          </div>
          <button
            onClick={runSuite}
            disabled={running}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#143325] disabled:opacity-70 text-[#FAF8F4] text-[12.5px] font-semibold transition-colors shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? `Running ${completedCount}/30…` : 'Re-run eval suite'}
          </button>
        </div>

        {/* Live Progress Bar when running */}
        {running && (
          <div className="h-1.5 rounded-full bg-[#E8E2D8] overflow-hidden">
            <motion.div
              className="h-full bg-[#1B4332]"
              animate={{ width: `${(completedCount / EVAL_INTENTS.length) * 100}%` }}
              transition={{ duration: 0.1 }}
            />
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white rounded-2xl border border-[#E8E2D8] p-4">
            <div className="flex items-center justify-between text-[#847B70] text-[11px] font-medium">
              <span>Task success</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-[#1B4332]" />
            </div>
            <div className="font-editorial text-[34px] text-[#1A1714] leading-none mt-2">
              {successRate}%
            </div>
            <div className="text-[11px] font-code text-[#847B70] mt-1">
              {passedCount}/{visibleSlice.length} passed
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#C6DDD0] bg-[#E8F1EC]/30 p-4">
            <div className="flex items-center justify-between text-[#1B4332] text-[11px] font-medium">
              <span>Constraint violations</span>
              <ShieldCheck className="w-3.5 h-3.5 text-[#1B4332]" />
            </div>
            <div className="font-editorial text-[34px] text-[#1B4332] leading-none mt-2">
              {violationCount}
            </div>
            <div className="text-[11px] font-code text-[#1B4332] mt-1">hard-blocked in code</div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D8] p-4">
            <div className="flex items-center justify-between text-[#847B70] text-[11px] font-medium">
              <span>Avg tool calls</span>
              <Wrench className="w-3.5 h-3.5" />
            </div>
            <div className="font-editorial text-[34px] text-[#1A1714] leading-none mt-2">
              {avgTools}
            </div>
            <div className="text-[11px] font-code text-[#847B70] mt-1">per intent</div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D8] p-4">
            <div className="flex items-center justify-between text-[#847B70] text-[11px] font-medium">
              <span>Avg latency</span>
              <Clock className="w-3.5 h-3.5" />
            </div>
            <div className="font-editorial text-[34px] text-[#1A1714] leading-none mt-2">
              {(avgLatency / 1000).toFixed(2)}s
            </div>
            <div className="text-[11px] font-code text-[#847B70] mt-1">{avgLatency}ms mean</div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D8] p-4">
            <div className="flex items-center justify-between text-[#847B70] text-[11px] font-medium">
              <span>Est. cost</span>
              <Coins className="w-3.5 h-3.5" />
            </div>
            <div className="font-editorial text-[34px] text-[#1A1714] leading-none mt-2">
              ${avgCost}
            </div>
            <div className="text-[11px] font-code text-[#847B70] mt-1">per order turn</div>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-medium border whitespace-nowrap transition-all ${
                filter === key
                  ? 'bg-[#1A1714] text-[#FAF8F4] border-[#1A1714]'
                  : 'bg-white text-[#59524A] border-[#E8E2D8] hover:border-[#CFC6B8]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Eval Results Table */}
        <div className="bg-white rounded-2xl border border-[#E8E2D8] overflow-hidden divide-y divide-[#F0EBE2]">
          {filtered.map((item: EvalIntent) => {
            const isOpen = expandedId === item.id;
            return (
              <div key={item.id}>
                <button
                  onClick={() => setExpandedId(isOpen ? null : item.id)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF8F4]/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#1B4332] shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#C85A2B] shrink-0" />
                    )}
                    <span className="font-code text-[11px] text-[#847B70] shrink-0">{item.id}</span>
                    <span className="text-[13.5px] font-medium text-[#1A1714] truncate">
                      {item.prompt}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-[#FAF8F4] border border-[#EAE4DA] text-[10.5px] font-code text-[#6B645C]">
                      {item.category.replace('_', ' ')}
                    </span>
                    <span className="hidden md:inline-block font-code text-[11px] text-[#847B70] w-14 text-right">
                      {item.toolCalls} calls
                    </span>
                    <span className="hidden md:inline-block font-code text-[11px] text-[#847B70] w-14 text-right">
                      {item.latencyMs}ms
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#847B70] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="px-5 pb-4 pt-2 bg-[#FAF8F4]/60 space-y-2.5 text-[12.5px]">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-3 rounded-xl bg-white border border-[#ECE6DC]">
                            <div className="text-[10.5px] font-code uppercase tracking-wider text-[#847B70] mb-1">
                              Expected
                            </div>
                            <div className="text-[#1A1714] leading-snug">{item.expectedOutcome}</div>
                          </div>
                          <div className="p-3 rounded-xl bg-white border border-[#ECE6DC]">
                            <div className="text-[10.5px] font-code uppercase tracking-wider text-[#847B70] mb-1">
                              Actual outcome
                            </div>
                            <div className="text-[#1A1714] leading-snug">{item.actualOutcome}</div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-code text-[#6B645C]">
                          <span>Profile: {item.profile.diet.toUpperCase()}</span>
                          <span>City: {item.profile.city}</span>
                          <span>Budget: ₹{item.profile.budget}</span>
                          <span>Cost: ${item.costUsd.toFixed(4)}</span>
                        </div>

                        {item.failureNote && (
                          <div className="p-3 rounded-xl bg-[#FCEEE7] border border-[#EFCAB8] space-y-1">
                            <div className="text-[11px] font-semibold text-[#9A3F1A]">
                              Walkthrough note — why it failed
                            </div>
                            <p className="text-[12px] text-[#7A3519] leading-relaxed">
                              {item.failureNote}
                            </p>
                            {item.fixApplied && (
                              <p className="text-[12px] text-[#1B4332] pt-1 font-medium">
                                Fix applied: {item.fixApplied}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
