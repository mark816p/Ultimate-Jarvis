import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopHudBar from './components/TopHudBar';
import BottomHudBar from './components/BottomHudBar';
import HudHome from './components/HudHome';
import TeamWorkspacePage from './components/TeamWorkspacePage';
import ChatPanel from './components/ChatPanel';
import TasksPage from './components/TasksPage';
import StatisticsPage from './components/StatisticsPage';
import MemoryPage from './components/MemoryPage';
import McpSkillsPage from './components/McpSkillsPage';
import ActiveTasksPage from './components/ActiveTasksPage';
import { useVoiceEngine } from './hooks/useVoiceEngine';

export default function App() {
  const [activeTab, setActiveTab] = useState('team');
  const [toolsSubTab, setToolsSubTab] = useState('mcp');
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
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState('main');
  const [sending, setSending] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [scheduleTick, setScheduleTick] = useState(0);
  const [memoryTick, setMemoryTick] = useState(0);
  const [toolTick, setToolTick] = useState(0);
  const [activeTasks, setActiveTasks] = useState([]);
  const [team, setTeam] = useState({ employees: [], channels: [], workingIds: [] });
  const [teamQueue, setTeamQueue] = useState({ paused: false, items: [] });
  const [approvals, setApprovals] = useState({ mode: 'safe', pending: [], history: [] });
  const [shutdownBanner, setShutdownBanner] = useState(false);

  const loadTeam = useCallback(async () => {
    try {
      const res = await fetch('/api/team');
      if (res.ok) {
        const data = await res.json();
        setTeam(data);
      }
    } catch {}
  }, []);

  const loadTeamQueue = useCallback(async () => {
    try {
      const res = await fetch('/api/team/queue');
      if (res.ok) {
        setTeamQueue(await res.json());
      }
    } catch {}
  }, []);

  const loadApprovals = useCallback(async () => {
    try {
      const res = await fetch('/api/approvals');
      if (res.ok) {
        setApprovals(await res.json());
      }
    } catch {}
  }, []);

  const seenProactiveIdsRef = useRef(new Set());
  const speakTextRef = useRef(null);
  const voiceAutoSpeakRef = useRef(true);
  voiceAutoSpeakRef.current = settings.voiceAutoSpeak !== false;

  const loadActiveTasks = useCallback(async () => {
    try {
      const res = await fetch('/api/active-tasks');
      if (res.ok) {
        const data = await res.json();
        setActiveTasks(data.tasks || []);
      }
    } catch {}
  }, []);

  const modelsInFlightRef = useRef(false);

  const loadModels = useCallback(async (forceRefresh = false) => {
    if (modelsInFlightRef.current && !forceRefresh) return;
    modelsInFlightRef.current = true;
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
      modelsInFlightRef.current = false;
      setRefreshingModels(false);
    }
  }, []);

  const loadChatHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/chat/history');
      if (res.ok) {
        const hd = await res.json();
        setMessages(hd.messages || []);
        if (hd.conversationId) setActiveConversationId(hd.conversationId);
        if (Array.isArray(hd.conversations)) setConversations(hd.conversations);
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
      if (hd.conversationId) setActiveConversationId(hd.conversationId);
      if (Array.isArray(hd.conversations)) setConversations(hd.conversations);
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
    loadTeam();
    loadTeamQueue();
    loadApprovals();
    loadModels(false);
  }, [loadActiveTasks, loadTeam, loadTeamQueue, loadApprovals, loadModels]);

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
    let lastOpencodeStatus = null;
    es.addEventListener('opencode_status', (e) => {
      try {
        const status = JSON.parse(e.data);
        setOpencodeStatus(status);
        if (
          lastOpencodeStatus !== null &&
          lastOpencodeStatus !== status.status &&
          (status.status === 'ready' || status.status === 'unavailable')
        ) {
          loadModels(false);
        }
        lastOpencodeStatus = status.status;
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
    es.addEventListener('proactive_speak', (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (!payload?.text) return;
        if (payload.id) {
          if (seenProactiveIdsRef.current.has(payload.id)) return;
          seenProactiveIdsRef.current.add(payload.id);
          if (seenProactiveIdsRef.current.size > 120) {
            const first = seenProactiveIdsRef.current.values().next().value;
            seenProactiveIdsRef.current.delete(first);
          }
        }
        if (payload.speak !== false && voiceAutoSpeakRef.current && speakTextRef.current) {
          speakTextRef.current(payload.text);
        }
      } catch {}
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
    es.addEventListener('team_updated', () => {
      loadTeam();
    });
    es.addEventListener('team_queue_updated', (e) => {
      try {
        setTeamQueue(JSON.parse(e.data));
      } catch {
        loadTeamQueue();
      }
    });
    es.addEventListener('approvals_updated', (e) => {
      try {
        setApprovals(JSON.parse(e.data));
      } catch {
        loadApprovals();
      }
    });
    es.addEventListener('team_status', (e) => {
      try {
        const { workingIds = [] } = JSON.parse(e.data);
        setTeam((prev) => ({
          ...prev,
          workingIds,
          employees: (prev.employees || []).map((emp) => ({
            ...emp,
            status: workingIds.includes(emp.id) ? 'working' : 'idle',
          })),
        }));
      } catch {}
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
  }, [loadActiveTasks, loadChatHistory, loadInitial, loadModels, loadTeam]);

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
  speakTextRef.current = speakText;

  const handleSendMessage = async (text) => {
    const now = Date.now();
    const userMsg = {
      id: `${now}-u`,
      role: 'user',
      content: text,
      source: 'chat',
      timestamp: new Date(now).toISOString(),
    };
    const assistantId = `${now}-a`;
    const placeholderAssistant = {
      id: assistantId,
      role: 'assistant',
      content: '',
      source: 'chat',
      streaming: true,
      timestamp: new Date(now).toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
    setSending(true);

    try {
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, source: 'chat' }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let sseBuf = '';
      let finalData = null;

      const handleEventBlock = (block) => {
        const lines = block.split(/\r?\n/);
        let eventName = 'message';
        const dataLines = [];
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (dataLines.length === 0) return;
        const payload = JSON.parse(dataLines.join('\n'));
        if (eventName === 'delta' && payload.text) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: `${m.content}${payload.text}` } : m
            )
          );
        } else if (eventName === 'tool_call') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, toolCalls: [...(m.toolCalls || []), payload] }
                : m
            )
          );
        } else if (eventName === 'done') {
          finalData = payload;
        } else if (eventName === 'error') {
          throw new Error(payload.error || 'Streaming failed');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuf += decoder.decode(value, { stream: true });
        let sep;
        while ((sep = sseBuf.indexOf('\n\n')) !== -1) {
          const block = sseBuf.slice(0, sep);
          sseBuf = sseBuf.slice(sep + 2);
          if (block.trim()) handleEventBlock(block);
        }
      }
      if (sseBuf.trim()) {
        handleEventBlock(sseBuf);
      }

      if (finalData) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: finalData.reply || m.content,
                  provider: finalData.provider,
                  model: finalData.model,
                  latencyMs: finalData.latencyMs,
                  tokens: finalData.tokens,
                  fallbackNotice: finalData.fallbackNotice || null,
                  activeSkills: finalData.activeSkills || [],
                  toolCalls: finalData.toolCalls || [],
                  streaming: false,
                }
              : m
          )
        );
        if (settings.voiceAutoSpeak && finalData.reply) {
          speakText(finalData.reply);
        }
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m))
        );
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: `Apologies, sir. An error occurred: ${err.message}`,
                streaming: false,
              }
            : m
        )
      );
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
    const res = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = await res.json();
      setMessages([]);
      if (data.conversation?.id) setActiveConversationId(data.conversation.id);
      if (Array.isArray(data.conversations)) setConversations(data.conversations);
    }
    setActiveTab('chat');
  };

  const handleSwitchConversation = async (id) => {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/activate`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      setMessages(data.messages || []);
      if (data.conversationId) setActiveConversationId(data.conversationId);
      if (Array.isArray(data.conversations)) setConversations(data.conversations);
    }
  };

  const handleDeleteConversation = async (id) => {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = await res.json();
      setMessages(data.messages || []);
      if (data.conversationId) setActiveConversationId(data.conversationId);
      if (Array.isArray(data.conversations)) setConversations(data.conversations);
    }
  };

  const isHud = activeTab === 'hud';

  return (
    <div
      className={`min-h-screen lg:h-screen flex flex-col lg:overflow-hidden transition-colors duration-300 ease-out ${
        isHud ? 'hud-bg-canvas text-[#d4f5ff]' : 'workspace-shell'
      }`}
    >
      <TopHudBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewChat={handleNewChat}
        onToggleWake={handleToggleWake}
        voiceState={voiceState}
        opencodeStatus={opencodeStatus}
        wakeStatus={wakeStatus}
        runningTasksCount={runningTasksCount}
        workingAgentsCount={team.workingIds?.length || 0}
        pendingApprovalsCount={approvals.pending?.length || 0}
        onShutdown={handleShutdown}
      />

      {shutdownBanner && (
        <div
          className={`mx-auto mt-2 px-4 py-1.5 rounded text-xs ${
            isHud
              ? 'border border-rose-400/40 bg-rose-950/60 text-rose-200 font-orbitron tracking-widest'
              : 'rounded-lg border border-rose-500/40 bg-rose-950/60 text-rose-200'
          }`}
        >
          J.A.R.V.I.S. SHUTDOWN SEQUENCE INITIATED
        </div>
      )}

      <main
        key={activeTab}
        className="animate-tab-enter flex-1 flex flex-col min-h-0 lg:overflow-hidden"
      >
        {activeTab === 'team' && (
          <TeamWorkspacePage
            team={team}
            onRefreshTeam={loadTeam}
            models={models}
            teamQueue={teamQueue}
            onRefreshQueue={loadTeamQueue}
            approvals={approvals}
            onRefreshApprovals={loadApprovals}
            voiceState={voiceState}
            onToggleMic={startListening}
            onSpeakText={speakText}
            settings={settings}
          />
        )}

        {activeTab === 'hud' && (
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
        )}

        {activeTab === 'chat' && (
          <ChatPanel
            messages={messages}
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSwitchConversation={handleSwitchConversation}
            onCreateConversation={handleNewChat}
            onDeleteConversation={handleDeleteConversation}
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

      {isHud && (
        <BottomHudBar
          telemetry={telemetry}
          waveformBars={waveformBars}
          voiceState={voiceState}
          opencodeStatus={opencodeStatus}
          wakeStatus={wakeStatus}
        />
      )}
    </div>
  );
}
