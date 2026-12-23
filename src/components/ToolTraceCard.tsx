import React, { useState } from 'react';
import { ChevronDown, ChevronRight, CheckCircle2, ShieldAlert, Wrench } from 'lucide-react';
import type { McpToolCall } from '../types';

export const ToolTraceCard: React.FC<{ calls: McpToolCall[] }> = ({ calls }) => {
  const [expandedList, setExpandedList] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  if (!calls || calls.length === 0) return null;

  const hasBlocked = calls.some((c) => c.status === 'blocked');
  const totalLatency = calls.reduce((sum, c) => sum + c.latencyMs, 0);

  return (
    <div className="mb-2.5">
      <button
        onClick={() => setExpandedList((v) => !v)}
        className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-code transition-colors border ${
          hasBlocked
            ? 'bg-[#FBEAEA]/70 border-[#EBCBCB] text-[#9B2C2C] hover:bg-[#FBEAEA]'
            : 'bg-[#F2EEE7]/80 border-[#E4DDD1] text-[#59524A] hover:bg-[#ECE6DC]'
        }`}
      >
        <Wrench className="w-3 h-3 shrink-0" />
        <span>
          {calls.length} MCP {calls.length === 1 ? 'tool' : 'tools'}
        </span>
        {hasBlocked && (
          <span className="px-1.5 py-0.5 rounded bg-white/80 text-[10px] font-semibold">
            guardrail triggered
          </span>
        )}
        <span className="text-[#847B70] text-[10.5px]">{totalLatency}ms</span>
        {expandedList ? (
          <ChevronDown className="w-3.5 h-3.5 opacity-70" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 opacity-70" />
        )}
      </button>

      {expandedList && (
        <div className="mt-2 rounded-xl border border-[#E8E2D8] bg-white overflow-hidden divide-y divide-[#F0EBE2]">
          {calls.map((call) => {
            const isOpen = openId === call.id;
            return (
              <div key={call.id}>
                <button
                  onClick={() => setOpenId(isOpen ? null : call.id)}
                  className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-[#FAF8F4] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {call.status === 'blocked' ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-[#A32A2A] shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                    )}
                    <span className="font-code text-[12px] font-medium text-[#1A1714]">
                      {call.tool}
                    </span>
                    {call.status === 'blocked' && (
                      <span className="text-[10px] font-code px-1.5 py-0.5 rounded bg-[#FBEAEA] text-[#A32A2A]">
                        BLOCKED
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10.5px] font-code text-[#847B70]">
                      {call.latencyMs}ms
                    </span>
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#847B70]" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#847B70]" />
                    )}
                  </div>
                </button>
                {isOpen && (
                  <div className="px-3 pb-3 pt-1 bg-[#FAF8F4]/70 space-y-2">
                    {call.guardrailReason && (
                      <div className="text-[11.5px] text-[#9B2C2C] bg-[#FBEAEA] border border-[#F0D1D1] rounded-lg px-2.5 py-1.5">
                        {call.guardrailReason}
                      </div>
                    )}
                    <div>
                      <div className="text-[10px] font-code uppercase tracking-wider text-[#847B70] mb-1">
                        Arguments
                      </div>
                      <pre className="text-[11px] font-code bg-[#1A1714] text-[#EAE4DA] rounded-lg p-2.5 overflow-x-auto leading-relaxed">
                        {JSON.stringify(call.args, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <div className="text-[10px] font-code uppercase tracking-wider text-[#847B70] mb-1">
                        Response
                      </div>
                      <pre className="text-[11px] font-code bg-[#F2EEE7] text-[#1A1714] rounded-lg p-2.5 overflow-x-auto leading-relaxed">
                        {JSON.stringify(call.result, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
