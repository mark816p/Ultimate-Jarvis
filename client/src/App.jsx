import React, { useState, useEffect, useCallback } from 'react';
import { Menu, Orbit } from 'lucide-react';
import TopHudBar from './components/TopHudBar';
import BottomHudBar from './components/BottomHudBar';
import HudHome from './components/HudHome';
import ChatPanel from './components/ChatPanel';
import TasksPage from './components/TasksPage';
import StatisticsPage from './components/StatisticsPage';
import MemoryPage from './components/MemoryPage';
import McpSkillsPage from './components/McpSkillsPage';
import ActiveTasksPage from './components/ActiveTasksPage';
import WorkspaceSidebar from './components/WorkspaceSidebar';
import { useVoiceEngine } from './hooks/useVoiceEngine';

const TAB_TITLES = {
  chat: 'Chat',
  active: 'Active Tasks',
  tasks: 'Tasks & Schedules',
  memory: 'Obsidian Memory Vault',
  stats: 'Statistics & Telemetry',
  tools: 'MCP Servers & Skills',
};

export default function App() {
  const [activeTab, setActiveTab] = useState('hud');
  const [toolsSubTab, setToolsSubTab] = useState('mcp');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [telemetry, setTelemetry] = useState({ cpu: 0, ram: 0, netKbps: 0 });
  const [opencodeStatus, setOpencodeStatus] = useState({ status: 'ready' });
  const [wakeStatus, setWakeStatus] = useState({
    enabled: true,
    state: 'stopped',
    device: '',
    rollingTranscript: [],
    followUpActive: false,
  });
  const [settings, setSettings] = useState({
    provider: 'auto',
    opencodeModel: 'mimo-v2.6-flash-free',
    geminiModel: 'gemini-flash-lite-latest',
    voiceId: 'onwK4e9ZLuTAKqWW03F9',
    voiceAutoSpeak: true,
    voiceSpeed: 1.06,
    voicePreset: 'natural',
    wakeWordEnabled: true,
  });
  const [models, setModels] = useState({ gemini: [], opencode: [] });
  const [voices, setVoices] = useState([]);
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [scheduleTick, setScheduleTick] = useState(0);
  const [memoryTick, setMemoryTick] = useState(0);
  const [toolTick, setToolTick] = useState(0);
  const [activeTasks, setActiveTasks] = useState([]);
  const [shutdownBanner, setShutdownBanner] = useState(false);

  const loadActiveTasks = useCallback(async () => {
    try {
      const res = await fetch('/api/active-tasks');
      if (res.ok) {
        const data = await res.json();
        setActiveTasks(data.tasks || []);
      }
    } catch {}
  }, []);

  const loadModels = useCallback(async (forceRefresh = false) => {
    setRefreshingModels(true);
    try {
      const res = await fetch(forceRefresh ? '/api/models?refresh=1' : '/api/models');
      if (res.ok) {
        const data = await res.json();
        setModels({ gemini: data.gemini || [], opencode: data.opencode || [] });
        if (data.opencodeStatus) setOpencodeStatus(data.opencodeStatus);
        if (data.voices) setVoices(data.voices);
      }
    } finally {
      setRefreshingModels(false);
    }
  }, []);

  const loadChatHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/chat/history');
      if (res.ok) {
        const hd = await res.json();
        setMessages(hd.messages || []);
      }
    } catch {}
  }, []);

  const loadInitial = useCallback(async () => {
    const [sRes, hRes, tRes, wRes] = await Promise.all([
      fetch('/api/settings'),
      fetch('/api/chat/history'),
      fetch('/api/telemetry'),
      fetch('/api/wake/status'),
    ]);
    if (sRes.ok) {
      const sd = await sRes.json();
      if (sd.settings) setSettings(sd.settings);
      if (sd.voices) setVoices(sd.voices);
    }
    if (hRes.ok) {
      const hd = await hRes.json();
      setMessages(hd.messages || []);
    }
    if (tRes.ok) {
      const td = await tRes.json();
      if (td.system) setTelemetry(td.system);
      if (td.opencode) setOpencodeStatus(td.opencode);
      if (td.wake) setWakeStatus(td.wake);
    }
    if (wRes.ok) {
      const wd = await wRes.json();
      setWakeStatus(wd);
    }
    loadActiveTasks();
    loadModels(false);
  }, [loadActiveTasks, loadModels]);

  useEffect(() => {
    loadInitial();

    // Live telemetry polling
    const tId = setInterval(async () => {
      try {
        const res = await fetch('/api/telemetry');
        if (res.ok) {
          const data = await res.json();
          if (data.system) setTelemetry(data.system);
          if (data.opencode) setOpencodeStatus(data.opencode);
          if (data.wake) setWakeStatus(data.wake);
        }
      } catch {}
    }, 3000);

    // Server-Sent Events for OpenCode readiness, Wake Word, scheduled tasks, and Obsidian memory
    const es = new EventSource('/api/events');
    es.addEventListener('opencode_status', (e) => {
      try {
        const status = JSON.parse(e.data);
        setOpencodeStatus(status);
        if (status.status === 'ready' || status.status === 'unavailable') {
          loadModels(false);
        }
      } catch {}
    });
    es.addEventListener('wake_status', (e) => {
      try {
        const ws = JSON.parse(e.data);
        setWakeStatus((prev) => ({ ...prev, ...ws }));
      } catch {}
    });
    es.addEventListener('wake_transcript', (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (Array.isArray(payload.rollingTranscript)) {
          setWakeStatus((prev) => ({ ...prev, rollingTranscript: payload.rollingTranscript }));
        }
      } catch {}
    });
    es.addEventListener('chat_updated', () => {
      loadChatHistory();
    });
    es.addEventListener('ui_navigate', (e) => {
      try {
        const nav = JSON.parse(e.data);
        if (nav.tab) setActiveTab(nav.tab);
        if (nav.subTab) setToolsSubTab(nav.subTab);
      } catch {}
    });
    es.addEventListener('settings_updated', (e) => {
      try {
        const nextSettings = JSON.parse(e.data);
        if (nextSettings && typeof nextSettings === 'object') {
          setSettings(nextSettings);
        }
      } catch {}
    });
    es.addEventListener('tasks_updated', () => {
      setScheduleTick((n) => n + 1);
    });
    es.addEventListener('ui_action', (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload?.action === 'clear_chat') {
          setMessages([]);
        }
      } catch {}
    });
    es.addEventListener('schedule_ran', () => {
      setScheduleTick((n) => n + 1);
      setMemoryTick((n) => n + 1);
    });
    es.addEventListener('memory_updated', () => {
      setMemoryTick((n) => n + 1);
    });
    es.addEventListener('mcp_updated', () => {
      setToolTick((n) => n + 1);
    });
    es.addEventListener('skills_updated', () => {
      setToolTick((n) => n + 1);
    });
    es.addEventListener('active_task_updated', () => {
      loadActiveTasks();
    });
    es.addEventListener('active_task_log', (e) => {
      try {
        const { id, lines } = JSON.parse(e.data);
        setActiveTasks((prev) =>
          prev.map((t) =>
            t.id === id ? { ...t, logs: [...(t.logs || []), ...lines].slice(-250) } : t
          )
        );
      } catch {}
    });

    return () => {
      clearInterval(tId);
      es.close();
    };
  }, [loadActiveTasks, loadChatHistory, loadInitial, loadModels]);

  const handleToggleWake = useCallback(async () => {
    const res = await fetch('/api/wake/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !wakeStatus.enabled }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.wake) setWakeStatus(data.wake);
      if (data.settings) setSettings(data.settings);
    }
  }, [wakeStatus.enabled]);

  const handleStopWakeSpeaking = useCallback(async () => {
    const res = await fetch('/api/wake/stop-speaking', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      if (data.wake) setWakeStatus(data.wake);
    }
  }, []);

  const handleClearWakeTranscript = useCallback(async () => {
    const res = await fetch('/api/wake/clear-transcript', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      if (data.wake) setWakeStatus(data.wake);
    }
  }, []);

  const handleUpdateSettings = useCallback(async (patch) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.settings) setSettings(data.settings);
    }
  }, []);

  const handleVoiceExchange = useCallback((userText, data) => {
    const nowIso = new Date().toISOString();
    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-vu`,
        role: 'user',
        content: userText,
        source: 'voice',
        timestamp: nowIso,
      },
      {
        id: `${Date.now()}-va`,
        role: 'assistant',
        content: data.reply,
        provider: data.provider,
        model: data.model,
        latencyMs: data.latencyMs,
        tokens: data.tokens,
        fallbackNotice: data.fallbackNotice || null,
        activeSkills: data.activeSkills || [],
        toolCalls: data.toolCalls || [],
        source: 'voice',
        timestamp: nowIso,
      },
    ]);
  }, []);

  const {
    voiceState,
    transcript,
    replyText,
    voiceError,
    audioLevel,
    waveformBars,
    startListening,
    speakText,
  } = useVoiceEngine({
    voiceId: settings.voiceId,
    voicePreset: settings.voicePreset,
    voiceSpeed: settings.voiceSpeed,
    onNewExchange: handleVoiceExchange,
  });

  const handleSendMessage = async (text) => {
    const userMsg = {
      id: `${Date.now()}-u`,
      role: 'user',
      content: text,
      source: 'chat',
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, source: 'chat' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      const assistantMsg = {
        id: `${Date.now()}-a`,
        role: 'assistant',
        content: data.reply,
        provider: data.provider,
        model: data.model,
        latencyMs: data.latencyMs,
        tokens: data.tokens,
        fallbackNotice: data.fallbackNotice || null,
        activeSkills: data.activeSkills || [],
        toolCalls: data.toolCalls || [],
        source: 'chat',
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (settings.voiceAutoSpeak) {
        speakText(data.reply);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-err`,
          role: 'assistant',
          content: `Apologies, sir. An error occurred: ${err.message}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleClearHistory = async () => {
    await fetch('/api/chat/history', { method: 'DELETE' });
    setMessages([]);
  };

  const handleShutdown = async () => {
    setShutdownBanner(true);
    await fetch('/api/system/shutdown', { method: 'POST' }).catch(() => {});
  };

  const runningTasksCount = activeTasks.filter((t) => t.status === 'running').length;

  const handleNewChat = async () => {
    await handleClearHistory();
    setActiveTab('chat');
  };

  if (activeTab === 'hud') {
    return (
      <div className="min-h-screen lg:h-screen flex flex-col hud-bg-canvas text-[#d4f5ff] lg:overflow-hidden">
        <TopHudBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          voiceState={voiceState}
          opencodeStatus={opencodeStatus}
          wakeStatus={wakeStatus}
          runningTasksCount={runningTasksCount}
          onShutdown={handleShutdown}
        />

        {shutdownBanner && (
          <div className="mx-auto mt-2 px-4 py-1.5 rounded border border-rose-400/40 bg-rose-950/60 text-rose-200 text-xs font-orbitron tracking-widest">
            J.A.R.V.I.S. SHUTDOWN SEQUENCE INITIATED
          </div>
        )}

        <main className="flex-1 flex flex-col lg:overflow-hidden">
          <HudHome
            voiceState={voiceState}
            transcript={transcript}
            replyText={replyText}
            voiceError={voiceError}
            audioLevel={audioLevel}
            onToggleMic={startListening}
            onOpenChat={() => setActiveTab('chat')}
            opencodeStatus={opencodeStatus}
            wakeStatus={wakeStatus}
            onToggleWake={handleToggleWake}
          />
        </main>

        <BottomHudBar
          telemetry={telemetry}
          waveformBars={waveformBars}
          voiceState={voiceState}
          opencodeStatus={opencodeStatus}
          wakeStatus={wakeStatus}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen flex workspace-shell lg:overflow-hidden">
      <WorkspaceSidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewChat={handleNewChat}
        messages={messages}
        runningTasksCount={runningTasksCount}
        wakeStatus={wakeStatus}
        onToggleWake={handleToggleWake}
        telemetry={telemetry}
        onShutdown={handleShutdown}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 lg:overflow-hidden">
        {/* Compact Mobile Top Header */}
        <header className="lg:hidden flex items-center justify-between px-3 py-2.5 border-b border-white/[0.08] bg-[#1b1b1a]">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="p-1.5 rounded-lg text-[#c5c5c2] hover:bg-[#2b2b2a] cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-serif-display text-base text-[#ececec]">
            {TAB_TITLES[activeTab] || 'J.A.R.V.I.S.'}
          </span>
          <button
            type="button"
            onClick={() => setActiveTab('hud')}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2b2b2a] border border-white/10 text-xs text-[#6ce5ff] cursor-pointer"
          >
            <Orbit className="w-3.5 h-3.5" />
            Orb
          </button>
        </header>

        {shutdownBanner && (
          <div className="mx-auto mt-2 px-4 py-1.5 rounded-lg border border-rose-500/40 bg-rose-950/60 text-rose-200 text-xs">
            J.A.R.V.I.S. shutdown sequence initiated...
          </div>
        )}

        <main className="flex-1 flex flex-col min-w-0 lg:overflow-hidden">
          {activeTab === 'chat' && (
            <ChatPanel
              messages={messages}
              onSendMessage={handleSendMessage}
              onClearHistory={handleClearHistory}
              sending={sending}
              settings={settings}
              models={models}
              voices={voices}
              opencodeStatus={opencodeStatus}
              wakeStatus={wakeStatus}
              onToggleWake={handleToggleWake}
              onStopWakeSpeaking={handleStopWakeSpeaking}
              onClearWakeTranscript={handleClearWakeTranscript}
              onUpdateSettings={handleUpdateSettings}
              onRefreshModels={() => loadModels(true)}
              refreshingModels={refreshingModels}
              voiceState={voiceState}
              onToggleMic={startListening}
              onSpeakText={speakText}
            />
          )}

          {activeTab === 'active' && (
            <ActiveTasksPage
              tasks={activeTasks}
              settings={settings}
              onRefresh={loadActiveTasks}
            />
          )}
          {activeTab === 'tasks' && <TasksPage onScheduleEvent={scheduleTick} />}
          {activeTab === 'stats' && <StatisticsPage />}
          {activeTab === 'memory' && <MemoryPage onMemoryEvent={memoryTick} />}
          {activeTab === 'tools' && (
            <McpSkillsPage onToolEvent={toolTick} initialSubTab={toolsSubTab} />
          )}
        </main>
      </div>
    </div>
  );
}
