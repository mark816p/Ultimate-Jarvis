import React from 'react';
import {
  Plus,
  MessageSquare,
  Cpu,
  CheckSquare,
  Brain,
  BarChart3,
  Plug,
  Orbit,
  PanelLeftClose,
  PanelLeftOpen,
  Power,
  Radio,
  X,
} from 'lucide-react';

export function JarvisStarburst({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <g stroke="#d97757" strokeWidth="2.1" strokeLinecap="round">
        <line x1="12" y1="2.5" x2="12" y2="21.5" />
        <line x1="2.5" y1="12" x2="21.5" y2="12" />
        <line x1="5.2" y1="5.2" x2="18.8" y2="18.8" />
        <line x1="18.8" y1="5.2" x2="5.2" y2="18.8" />
        <line x1="8.2" y1="3.4" x2="15.8" y2="20.6" />
        <line x1="20.6" y1="8.2" x2="3.4" y2="15.8" />
      </g>
    </svg>
  );
}

const NAV_ITEMS = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'active', label: 'Active Tasks', icon: Cpu },
  { id: 'tasks', label: 'Tasks & Schedules', icon: CheckSquare },
  { id: 'memory', label: 'Memory Vault', icon: Brain },
  { id: 'stats', label: 'Statistics', icon: BarChart3 },
  { id: 'tools', label: 'MCP & Skills', icon: Plug },
  { id: 'hud', label: 'Voice Orb (HUD)', icon: Orbit },
];

export default function WorkspaceSidebar({
  activeTab,
  onSelectTab,
  onNewChat,
  messages = [],
  runningTasksCount = 0,
  wakeStatus,
  onToggleWake,
  telemetry,
  onShutdown,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) {
  const recentPrompts = [...messages]
    .filter((m) => m.role === 'user' && m.content)
    .reverse()
    .slice(0, 12);

  const selectAndClose = (id) => {
    onSelectTab(id);
    if (onCloseMobile) onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full w-full select-none">
      {/* Top Brand Header */}
      <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2.5">
        {!collapsed && (
          <button
            type="button"
            onClick={() => selectAndClose('chat')}
            className="flex items-center gap-2 text-left cursor-pointer group"
          >
            <JarvisStarburst className="w-5 h-5 transition-transform group-hover:rotate-12" />
            <span className="font-serif-display text-[19px] font-medium tracking-tight text-[#ececec]">
              J.A.R.V.I.S.
            </span>
          </button>
        )}
        {collapsed && (
          <button
            type="button"
            onClick={() => selectAndClose('chat')}
            className="mx-auto cursor-pointer"
            title="J.A.R.V.I.S."
          >
            <JarvisStarburst className="w-5 h-5" />
          </button>
        )}
        {!collapsed && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              className="hidden lg:inline-flex p-1.5 rounded-lg text-[#9b9b99] hover:text-[#ececec] hover:bg-[#2b2b2a] transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              title="Close menu"
              className="lg:hidden p-1.5 rounded-lg text-[#9b9b99] hover:text-[#ececec] hover:bg-[#2b2b2a] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {collapsed && (
        <div className="px-2 pb-2 hidden lg:flex justify-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            className="p-1.5 rounded-lg text-[#9b9b99] hover:text-[#ececec] hover:bg-[#2b2b2a] transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* + New Action Button */}
      <div className="px-2.5 pb-2">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (onCloseMobile) onCloseMobile();
          }}
          title="New conversation"
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
          } py-2 rounded-lg bg-[#2b2b2a] hover:bg-[#353533] border border-white/[0.08] text-[13px] font-medium text-[#ececec] transition-colors cursor-pointer`}
        >
          <Plus className="w-4 h-4 text-[#d97757] shrink-0" />
          {!collapsed && <span>New</span>}
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Workspace navigation" className="px-2 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectAndClose(item.id)}
              title={item.label}
              className={`w-full flex items-center ${
                collapsed ? 'justify-center px-2' : 'justify-between px-3'
              } py-2 rounded-lg text-[13px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[#2b2b2a] text-[#ececec] font-medium'
                  : 'text-[#b4b4b2] hover:text-[#ececec] hover:bg-[#232322]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    item.id === 'hud'
                      ? 'text-[#6ce5ff]'
                      : active
                      ? 'text-[#d97757]'
                      : 'text-[#9b9b99]'
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && item.id === 'active' && runningTasksCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#d97757]/20 text-[#f0a58d] text-[10px] font-mono">
                  {runningTasksCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Recent Conversations */}
      {!collapsed && (
        <div className="flex-1 overflow-y-auto workspace-scroll px-2.5 pt-4 pb-2">
          <div className="px-2 pb-1.5 text-[11px] font-medium text-[#8e8e8b]">
            Recent prompts
          </div>
          {recentPrompts.length === 0 ? (
            <div className="px-2 py-2 text-[12px] text-[#6f6f6d]">
              No recent prompts yet.
            </div>
          ) : (
            <div className="space-y-0.5">
              {recentPrompts.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => selectAndClose('chat')}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[12.5px] text-[#c5c5c2] hover:bg-[#232322] hover:text-[#ececec] truncate transition-colors cursor-pointer"
                  title={m.content}
                >
                  {m.content}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {collapsed && <div className="flex-1" />}

      {/* Bottom User & System Footer */}
      <div className="border-t border-white/[0.08] p-2.5 space-y-2">
        {!collapsed && (
          <div className="flex items-center justify-between px-1.5 text-[11px] text-[#9b9b99]">
            <button
              type="button"
              onClick={onToggleWake}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#232322] hover:bg-[#2b2b2a] border border-white/[0.07] text-[#d4d4d2] cursor-pointer"
              title="Toggle always-on headless wake word"
            >
              <Radio
                className={`w-3 h-3 ${
                  wakeStatus?.enabled ? 'text-emerald-400 animate-pulse' : 'text-[#7c7c7a]'
                }`}
              />
              <span>Wake: {wakeStatus?.enabled ? 'ON' : 'OFF'}</span>
            </button>
            <span className="font-mono text-[10px] text-[#7c7c7a]">
              {telemetry?.cpu ?? 0}% · {telemetry?.ram ?? 0}%
            </span>
          </div>
        )}

        <div className="flex items-center justify-between px-1.5 pt-0.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-[#10a37f] text-[#052e23] font-semibold text-xs flex items-center justify-center shrink-0">
              S
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-[#ececec] truncate">Sir</div>
                <div className="text-[10.5px] text-[#8e8e8b] truncate">Obsidian + Voice</div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={onShutdown}
              title="Power down J.A.R.V.I.S."
              className="p-1.5 rounded-lg text-[#8e8e8b] hover:text-rose-400 hover:bg-[#2b2b2a] transition-colors cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 workspace-sidebar transition-all duration-200 ${
          collapsed ? 'w-[64px]' : 'w-[260px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[270px] max-w-[85vw] h-full workspace-sidebar flex flex-col">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
