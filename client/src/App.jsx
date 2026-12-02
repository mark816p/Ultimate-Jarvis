import React, { useState, useEffect, useCallback } from 'react';
import TopHudBar from './components/TopHudBar';
import BottomHudBar from './components/BottomHudBar';
import HudHome from './components/HudHome';
import ChatPanel from './components/ChatPanel';
import TasksPage from './components/TasksPage';
import StatisticsPage from './components/StatisticsPage';
import MemoryPage from './components/MemoryPage';
import McpSkillsPage from './components/McpSkillsPage';
import ActiveTasksPage from './components/ActiveTasksPage';
import { useVoiceEngine } from './hooks/useVoiceEngine';

export default function App() {
  const [activeTab, setActiveTab] = useState('hud');
  const [telemetry, setTelemetry] = useState({ cpu: 0, ram: 0, netKbps: 0 });
  const [omnirouteStatus, setOmnirouteStatus] = useState({ status: 'starting' });
  const [settings, setSettings] = useState({
    provider: 'auto',
    omnirouteModel: 'agy/gemini-3-flash',
    geminiModel: 'gemini-flash-lite-latest',
    voiceId: 'onwK4e9ZLuTAKqWW03F9',
    voiceAutoSpeak: true,
    voiceSpeed: 1.06,
    voicePreset: 'natural',
  });
  const [models, setModels] = useState({ gemini: [], omniroute: [] });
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
        setModels({ gemini: data.gemini || [], omniroute: data.omniroute || [] });
        if (data.omnirouteStatus) setOmnirouteStatus(data.omnirouteStatus);
        if (data.voices) setVoices(data.voices);
      }
    } finally {
      setRefreshingModels(false);
    }
  }, []);

  const loadInitial = useCallback(async () => {
    const [sRes, hRes, tRes] = await Promise.all([
      fetch('/api/settings'),
      fetch('/api/chat/history'),
      fetch('/api/telemetry'),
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
      if (td.omniroute) setOmnirouteStatus(td.omniroute);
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
          if (data.omniroute) setOmnirouteStatus(data.omniroute);
        }
      } catch {}
    }, 3000);

    // Server-Sent Events for OmniRoute readiness, scheduled task completion, and Obsidian memory updates
    const es = new EventSource('/api/events');
    es.addEventListener('omniroute_status', (e) => {
      try {
        const status = JSON.parse(e.data);
        setOmnirouteStatus(status);
        if (status.status === 'running') {
          loadModels();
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
  }, [loadActiveTasks, loadInitial, loadModels]);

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

  return (
    <div className="min-h-screen lg:h-screen flex flex-col hud-bg-canvas text-[#d4f5ff] lg:overflow-hidden">
      <TopHudBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        voiceState={voiceState}
        omnirouteStatus={omnirouteStatus}
        runningTasksCount={runningTasksCount}
        onShutdown={handleShutdown}
      />

      {shutdownBanner && (
        <div className="mx-auto mt-2 px-4 py-1.5 rounded border border-rose-400/40 bg-rose-950/60 text-rose-200 text-xs font-orbitron tracking-widest">
          J.A.R.V.I.S. SHUTDOWN SEQUENCE INITIATED
        </div>
      )}

      <main className="flex-1 flex flex-col lg:overflow-hidden">
        {activeTab === 'hud' && (
          <HudHome
            voiceState={voiceState}
            transcript={transcript}
            replyText={replyText}
            voiceError={voiceError}
            audioLevel={audioLevel}
            onToggleMic={startListening}
            onOpenChat={() => setActiveTab('chat')}
            omnirouteStatus={omnirouteStatus}
          />
        )}

        {activeTab === 'chat' && (
          <ChatPanel
            messages={messages}
            onSendMessage={handleSendMessage}
            onClearHistory={handleClearHistory}
            sending={sending}
            settings={settings}
            models={models}
            voices={voices}
            omnirouteStatus={omnirouteStatus}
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
        {activeTab === 'tools' && <McpSkillsPage onToolEvent={toolTick} />}
      </main>

      <BottomHudBar
        telemetry={telemetry}
        waveformBars={waveformBars}
        voiceState={voiceState}
        omnirouteStatus={omnirouteStatus}
      />
    </div>
  );
}
