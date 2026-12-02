import React, { useState, useEffect } from 'react';
import {
  Terminal,
  Cpu,
  Globe,
  AppWindow,
  Play,
  Square,
  Trash2,
  Loader2,
  CheckCircle2,
  XCircle,
  Ban,
} from 'lucide-react';

function formatElapsed(startedAt, finishedAt, durationMs) {
  if (durationMs != null) return `${(durationMs / 1000).toFixed(1)}s`;
  const ms = (finishedAt ? new Date(finishedAt).getTime() : Date.now()) - new Date(startedAt).getTime();
  return `${Math.max(0, ms / 1000).toFixed(0)}s`;
}

export default function ActiveTasksPage({ tasks = [], settings, onRefresh }) {
  const [mode, setMode] = useState('claude-code'); // 'claude-code' | 'ai'
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [cwd, setCwd] = useState('C:\\Users\\kinja\\.gemini\\antigravity\\scratch\\jarvis');
  const [quickApp, setQuickApp] = useState('');
  const [quickUrl, setQuickUrl] = useState('');
  const [launching, setLaunching] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [, setTick] = useState(0);

  // Tick every second while any task is running to keep elapsed timers live
  const hasRunning = tasks.some((t) => t.status === 'running');
  useEffect(() => {
    if (!hasRunning) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [hasRunning]);

  const handleLaunch = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLaunching(true);
    setFeedback('');
    try {
      const endpoint =
        mode === 'claude-code' ? '/api/active-tasks/claude-code' : '/api/active-tasks/ai';
      const body =
        mode === 'claude-code'
          ? {
              title: title.trim() || undefined,
              prompt: prompt.trim(),
              cwd: cwd.trim() || undefined,
              model: settings?.omnirouteModel,
              waitForCompletion: false,
            }
          : {
              title: title.trim() || undefined,
              prompt: prompt.trim(),
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed starting task');
      setTitle('');
      setPrompt('');
      setFeedback(data.message || 'Dispatched in background');
      if (onRefresh) onRefresh();
    } catch (err) {
      setFeedback(`Error: ${err.message}`);
    } finally {
      setLaunching(false);
    }
  };

  const handleCancel = async (id) => {
    await fetch(`/api/active-tasks/${id}/cancel`, { method: 'POST' });
    if (onRefresh) onRefresh();
  };

  const handleClearFinished = async () => {
    await fetch('/api/active-tasks/finished', { method: 'DELETE' });
    if (onRefresh) onRefresh();
  };

  const handleOpenApp = async (e) => {
    e.preventDefault();
    if (!quickApp.trim()) return;
    setFeedback('');
    const res = await fetch('/api/control/app/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appName: quickApp.trim() }),
    });
    const d = await res.json();
    setFeedback(res.ok ? `Launched ${d.app}` : `Error: ${d.error}`);
    setQuickApp('');
  };

  const handleOpenBrowser = async (e) => {
    e.preventDefault();
    if (!quickUrl.trim()) return;
    setFeedback('');
    const res = await fetch('/api/control/browser/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: quickUrl.trim() }),
    });
    const d = await res.json();
    setFeedback(res.ok ? `Opened ${d.title || d.url}` : `Error: ${d.error}`);
    setQuickUrl('');
  };

  const runningCount = tasks.filter((t) => t.status === 'running').length;

  const statusBadge = (st) => {
    if (st === 'running')
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#05293b] border border-[#6ce5ff]/60 text-[#8ef2ff] text-[10px] font-orbitron">
          <Loader2 className="w-3 h-3 animate-spin" /> RUNNING
        </span>
      );
    if (st === 'completed')
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-orbitron">
          <CheckCircle2 className="w-3 h-3" /> DONE
        </span>
      );
    if (st === 'cancelled')
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-orbitron">
          <Ban className="w-3 h-3" /> CANCELLED
        </span>
      );
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-400/40 text-rose-300 text-[10px] font-orbitron">
        <XCircle className="w-3 h-3" /> FAILED
      </span>
    );
  };

  return (
    <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 overflow-y-auto space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-orbitron text-sm sm:text-base tracking-[0.22em] text-[#9ef2ff] flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#6ce5ff]" />
            ACTIVE CONCURRENT TASKS & CLAUDE CODE
          </h2>
          <p className="text-[11px] font-mono-hud text-[#6daec2]">
            Run multiple Claude Code (OmniRoute: {settings?.omnirouteModel}) & AI tasks simultaneously
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded border border-[#5ce1ff]/30 bg-[#03131d] text-[11px] font-mono-hud text-[#9ef2ff]">
            {runningCount} ACTIVE
          </span>
          {tasks.some((t) => t.status !== 'running') && (
            <button
              onClick={handleClearFinished}
              className="px-2.5 py-1 rounded border border-[#5ce1ff]/25 text-[#8ad8ee] hover:border-[#6ce5ff] text-[10px] font-orbitron flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              CLEAR FINISHED
            </button>
          )}
        </div>
      </div>

      {/* Launchers Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Parallel Task Launcher */}
        <form onSubmit={handleLaunch} className="lg:col-span-8 hud-panel rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5ce1ff]/20 pb-2">
            <span className="font-orbitron text-xs tracking-[0.18em] text-[#9ef2ff]">
              DISPATCH CONCURRENT TASK
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setMode('claude-code')}
                className={`px-2.5 py-1 rounded text-[10px] font-orbitron flex items-center gap-1 cursor-pointer ${
                  mode === 'claude-code'
                    ? 'bg-[#5ce1ff]/20 border border-[#6ce5ff] text-[#b8f4ff]'
                    : 'border border-[#5ce1ff]/20 text-[#7ab8cc]'
                }`}
              >
                <Terminal className="w-3 h-3" />
                CLAUDE CODE (OMNIROUTE)
              </button>
              <button
                type="button"
                onClick={() => setMode('ai')}
                className={`px-2.5 py-1 rounded text-[10px] font-orbitron flex items-center gap-1 cursor-pointer ${
                  mode === 'ai'
                    ? 'bg-[#5ce1ff]/20 border border-[#6ce5ff] text-[#b8f4ff]'
                    : 'border border-[#5ce1ff]/20 text-[#7ab8cc]'
                }`}
              >
                <Cpu className="w-3 h-3" />
                PARALLEL AI
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional task label..."
              className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
            />
            {mode === 'claude-code' && (
              <input
                type="text"
                value={cwd}
                onChange={(e) => setCwd(e.target.value)}
                placeholder="Working directory (cwd)"
                className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs font-mono-hud text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
              />
            )}
          </div>

          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              mode === 'claude-code'
                ? `Describe the coding task for Claude Code (runs via OmniRoute model ${settings?.omnirouteModel})...`
                : 'Describe an independent research/writing task to run in parallel...'
            }
            className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded px-3 py-2 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
          />

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono-hud text-[#6daec2] truncate">
              {feedback ||
                (mode === 'claude-code'
                  ? `Model: ${settings?.omnirouteModel} (via OmniRoute)`
                  : 'Uses your active universal model setting')}
            </span>
            <button
              type="submit"
              disabled={!prompt.trim() || launching}
              className="px-4 py-1.5 rounded border border-[#6ce5ff]/60 bg-[#062a3d] hover:bg-[#093d57] text-[#b8f4ff] font-orbitron text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              LAUNCH PARALLEL TASK
            </button>
          </div>
        </form>

        {/* Quick App & Browser Control */}
        <div className="lg:col-span-4 hud-panel rounded-md p-4 space-y-3">
          <div className="font-orbitron text-xs tracking-[0.18em] text-[#9ef2ff] border-b border-[#5ce1ff]/20 pb-2">
            QUICK APP & BROWSER LAUNCHER
          </div>

          <form onSubmit={handleOpenApp} className="space-y-1.5">
            <label className="text-[10px] font-mono-hud text-[#7ab8cc] flex items-center gap-1.5">
              <AppWindow className="w-3 h-3 text-[#6ce5ff]" />
              OPEN WINDOWS APP
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={quickApp}
                onChange={(e) => setQuickApp(e.target.value)}
                placeholder="e.g. notepad, vscode, calc, chrome"
                className="flex-1 bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded border border-[#6ce5ff]/50 bg-[#062a3d] text-[#b8f4ff] text-[10px] font-orbitron cursor-pointer"
              >
                OPEN
              </button>
            </div>
          </form>

          <form onSubmit={handleOpenBrowser} className="space-y-1.5">
            <label className="text-[10px] font-mono-hud text-[#7ab8cc] flex items-center gap-1.5">
              <Globe className="w-3 h-3 text-[#6ce5ff]" />
              CONTROLLED BROWSER NAVIGATE
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="https://github.com"
                className="flex-1 bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded border border-[#6ce5ff]/50 bg-[#062a3d] text-[#b8f4ff] text-[10px] font-orbitron cursor-pointer"
              >
                GO
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Live Concurrent Task Cards */}
      {tasks.length === 0 ? (
        <div className="hud-panel rounded-md p-10 text-center text-xs font-mono-hud text-[#6daec2]/75">
          No concurrent tasks running. Launch multiple Claude Code or AI tasks above, or ask J.A.R.V.I.S. in Chat to execute tasks in parallel.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {tasks.map((t) => (
            <div key={t.id} className="hud-panel rounded-md p-3.5 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {statusBadge(t.status)}
                    <span className="px-1.5 py-0.5 rounded bg-[#020d15] border border-[#5ce1ff]/20 text-[9px] font-mono-hud text-[#8ad8ee] uppercase">
                      {t.type}
                    </span>
                    <span className="text-[10px] font-mono-hud text-[#6daec2]">
                      {formatElapsed(t.startedAt, t.finishedAt, t.durationMs)}
                    </span>
                  </div>
                  <h3 className="font-orbitron text-xs text-[#c8f4ff] mt-1.5 truncate">
                    {t.title}
                  </h3>
                  <div className="text-[10px] font-mono-hud text-[#6daec2]/80 truncate">
                    {t.model ? `Model: ${t.model}` : ''}
                    {t.cwd ? ` · ${t.cwd}` : ''}
                  </div>
                </div>

                {t.status === 'running' && (
                  <button
                    onClick={() => handleCancel(t.id)}
                    className="px-2 py-1 rounded border border-rose-400/40 bg-rose-500/10 text-rose-300 text-[10px] font-orbitron flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Square className="w-2.5 h-2.5" />
                    CANCEL
                  </button>
                )}
              </div>

              {/* Live Streaming Log / Result Terminal */}
              <div className="bg-[#01090f] border border-[#5ce1ff]/20 rounded p-2.5 max-h-52 overflow-y-auto font-mono-hud text-[11px] leading-relaxed text-[#bceeff] space-y-0.5">
                {t.error && <div className="text-rose-300">Error: {t.error}</div>}
                {(t.logs || []).length > 0 ? (
                  t.logs.map((line, i) => (
                    <div key={i} className="whitespace-pre-wrap break-words">
                      {line}
                    </div>
                  ))
                ) : t.result ? (
                  <div className="whitespace-pre-wrap break-words">{t.result}</div>
                ) : (
                  <div className="text-[#6daec2]/60">Awaiting output...</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
