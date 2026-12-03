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
  const [cwd, setCwd] = useState('D:\\AI Creations\\Ultimate Jarvis');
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
              model: settings?.opencodeModel,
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
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#d97757]/15 border border-[#d97757]/40 text-[#f0a58d] text-[11px] font-medium">
          <Loader2 className="w-3 h-3 animate-spin" /> Running
        </span>
      );
    if (st === 'completed')
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[11px] font-medium">
          <CheckCircle2 className="w-3 h-3" /> Done
        </span>
      );
    if (st === 'cancelled')
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[11px] font-medium">
          <Ban className="w-3 h-3" /> Cancelled
        </span>
      );
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-400/35 text-rose-300 text-[11px] font-medium">
        <XCircle className="w-3 h-3" /> Failed
      </span>
    );
  };

  return (
    <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 overflow-y-auto workspace-scroll space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif-display text-2xl text-[#ececec] flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-[#d97757]" />
            Active Concurrent Tasks & Claude Code
          </h2>
          <p className="text-xs text-[#9b9b99] mt-0.5">
            Run multiple Claude Code (OpenCode: {settings?.opencodeModel}) & AI tasks simultaneously
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg border border-white/[0.08] bg-[#282827] text-xs text-[#ececec]">
            {runningCount} active
          </span>
          {tasks.some((t) => t.status !== 'running') && (
            <button
              onClick={handleClearFinished}
              className="px-2.5 py-1 rounded-lg border border-white/[0.1] bg-[#282827] hover:bg-[#333331] text-[#d4d4d2] text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear finished
            </button>
          )}
        </div>
      </div>

      {/* Launchers Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Parallel Task Launcher */}
        <form onSubmit={handleLaunch} className="lg:col-span-8 workspace-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
            <span className="text-sm font-medium text-[#ececec]">
              Dispatch Concurrent Task
            </span>
            <div className="flex gap-1 bg-[#1b1b1a] p-0.5 rounded-lg border border-white/[0.06]">
              <button
                type="button"
                onClick={() => setMode('claude-code')}
                className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'claude-code'
                    ? 'bg-[#353533] text-[#ececec] font-medium'
                    : 'text-[#9b9b99] hover:text-[#ececec]'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-[#d97757]" />
                Claude Code (OpenCode)
              </button>
              <button
                type="button"
                onClick={() => setMode('ai')}
                className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'ai'
                    ? 'bg-[#353533] text-[#ececec] font-medium'
                    : 'text-[#9b9b99] hover:text-[#ececec]'
                }`}
              >
                <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                Parallel AI
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional task label..."
              className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
            />
            {mode === 'claude-code' && (
              <input
                type="text"
                value={cwd}
                onChange={(e) => setCwd(e.target.value)}
                placeholder="Working directory (cwd)"
                className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-3 py-2 text-xs font-mono text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
              />
            )}
          </div>

          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              mode === 'claude-code'
                ? `Describe the coding task for Claude Code (runs via OpenCode model ${settings?.opencodeModel})...`
                : 'Describe an independent research/writing task to run in parallel...'
            }
            className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
          />

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#9b9b99] truncate">
              {feedback ||
                (mode === 'claude-code'
                  ? `Model: ${settings?.opencodeModel} (via OpenCode)`
                  : 'Uses your active universal model setting')}
            </span>
            <button
              type="submit"
              disabled={!prompt.trim() || launching}
              className="px-4 py-1.5 rounded-lg bg-[#d97757] hover:bg-[#e28567] text-white font-medium text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              Launch Parallel Task
            </button>
          </div>
        </form>

        {/* Quick App & Browser Control */}
        <div className="lg:col-span-4 workspace-card p-4 space-y-3.5">
          <div className="text-sm font-medium text-[#ececec] border-b border-white/[0.08] pb-2.5">
            Quick App & Browser Launcher
          </div>

          <form onSubmit={handleOpenApp} className="space-y-1.5">
            <label className="text-[11px] text-[#9b9b99] flex items-center gap-1.5">
              <AppWindow className="w-3.5 h-3.5 text-[#d97757]" />
              Open Windows App
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={quickApp}
                onChange={(e) => setQuickApp(e.target.value)}
                placeholder="e.g. notepad, vscode, calc, chrome"
                className="flex-1 bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#353533] hover:bg-[#40403e] text-[#ececec] text-xs font-medium cursor-pointer"
              >
                Open
              </button>
            </div>
          </form>

          <form onSubmit={handleOpenBrowser} className="space-y-1.5">
            <label className="text-[11px] text-[#9b9b99] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              Controlled Browser Navigate
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="https://github.com"
                className="flex-1 bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#353533] hover:bg-[#40403e] text-[#ececec] text-xs font-medium cursor-pointer"
              >
                Go
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Live Concurrent Task Cards */}
      {tasks.length === 0 ? (
        <div className="workspace-card p-10 text-center text-xs text-[#8e8e8b]">
          No concurrent tasks running. Launch multiple Claude Code or AI tasks above, or ask J.A.R.V.I.S. in Chat or Voice to execute tasks in parallel.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {tasks.map((t) => (
            <div key={t.id} className="workspace-card p-4 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {statusBadge(t.status)}
                    <span className="px-2 py-0.5 rounded-md bg-[#1b1b1a] border border-white/[0.08] text-[10px] font-mono text-[#b4b4b2] uppercase">
                      {t.type}
                    </span>
                    <span className="text-[11px] font-mono text-[#9b9b99]">
                      {formatElapsed(t.startedAt, t.finishedAt, t.durationMs)}
                    </span>
                  </div>
                  <h3 className="text-sm font-medium text-[#ececec] mt-2 truncate">
                    {t.title}
                  </h3>
                  <div className="text-[11px] font-mono text-[#8e8e8b] truncate">
                    {t.model ? `Model: ${t.model}` : ''}
                    {t.cwd ? ` · ${t.cwd}` : ''}
                  </div>
                </div>

                {t.status === 'running' && (
                  <button
                    onClick={() => handleCancel(t.id)}
                    className="px-2.5 py-1 rounded-lg border border-rose-400/40 bg-rose-500/15 text-rose-300 text-xs flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Square className="w-3 h-3" />
                    Cancel
                  </button>
                )}
              </div>

              {/* Live Streaming Log / Result Terminal */}
              <div className="bg-[#161615] border border-white/[0.08] rounded-lg p-3 max-h-52 overflow-y-auto workspace-scroll font-mono text-[11.5px] leading-relaxed text-[#d4d4d2] space-y-0.5">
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
                  <div className="text-[#7c7c7a]">Awaiting output...</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
