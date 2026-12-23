import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { CartPanel } from './components/CartPanel';
import { GenieView } from './components/GenieView';
import { ExploreView } from './components/ExploreView';
import { OrdersView } from './components/OrdersView';
import { McpStudioView } from './components/McpStudioView';
import { EvalsView } from './components/EvalsView';
import { ProfileModal } from './components/ProfileModal';
import { GroupOrderModal } from './components/GroupOrderModal';

const AppShell: React.FC = () => {
  const { activeTab, toast } = useApp();

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#FAF8F4] text-[#1A1714]">
      <Sidebar />

      <main className="flex-1 flex min-w-0 h-full overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="flex-1 flex min-w-0 h-full"
          >
            {activeTab === 'genie' && <GenieView />}
            {activeTab === 'explore' && <ExploreView />}
            {activeTab === 'orders' && <OrdersView />}
            {activeTab === 'mcp' && <McpStudioView />}
            {activeTab === 'evals' && <EvalsView />}
          </motion.div>
        </AnimatePresence>

        {(activeTab === 'genie' || activeTab === 'explore') && <CartPanel />}
      </main>

      <ProfileModal />
      <GroupOrderModal />

      {/* Global Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className={`fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg border text-[12.5px] font-medium whitespace-nowrap max-w-[90vw] truncate ${
              toast.kind === 'err'
                ? 'bg-[#1A1714] text-[#FBD5D5] border-[#3F2020]'
                : toast.kind === 'warn'
                ? 'bg-[#1A1714] text-[#FBE6B5] border-[#42341A]'
                : 'bg-[#1A1714] text-[#FAF8F4] border-[#2E2A25]'
            }`}
          >
            {toast.kind === 'err' ? (
              <ShieldAlert className="w-4 h-4 text-[#F87171] shrink-0" />
            ) : toast.kind === 'warn' ? (
              <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#6EE7B7] shrink-0" />
            )}
            <span className="truncate">{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
