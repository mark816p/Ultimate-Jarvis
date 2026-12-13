import React, { useState, useEffect, useCallback } from 'react';
import { Activity, Cpu, Database, MessageSquare, Mic, Clock, RefreshCw } from 'lucide-react';

function KpiCard({ icon: Icon, label, value, sub }) {
  return (
    <div className="workspace-card p-3.5 sm:p-4 flex flex-col justify-between min-w-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 text-[#9b9b99] mb-2 min-w-0">
        <span className="text-[11px] font-medium tracking-wide truncate" title={label}>
          {label}
        </span>
        <Icon className="w-4 h-4 text-[#d97757] shrink-0" />
      </div>
      <div
        className="font-serif-display text-xl sm:text-2xl text-[#ececec] truncate tabular-nums"
        title={String(value)}
      >
        {value}
      </div>
      {sub && (
        <div className="text-[11px] text-[#8e8e8b] mt-1 truncate" title={sub}>
          {sub}
        </div>
      )}
    </div>
  );
}

function MiniSparkline({ points, color = '#d97757', max = 100 }) {
  if (!points || points.length < 2) {
    return <div className="h-14 flex items-center text-[11px] text-[#7c7c7a]">Sampling...</div>;
  }
  const w = 240;
  const h = 52;
  const step = w / Math.max(1, points.length - 1);
  const path = points
    .map((v, i) => {
      const x = (i * step).toFixed(1);
      const y = (h - (Math.min(max, Math.max(0, v)) / max) * (h - 8) - 4).toFixed(1);
      return `${i === 0 ? 'M' : 'L'}${x},${y}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="w-full h-14 block overflow-hidden"
    >
      <path d={path} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function StatisticsPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/stats');
      if (res.ok) {
        setStats(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
    const id = setInterval(fetchStats, 5000);
    return () => clearInterval(id);
  }, [fetchStats]);

  if (loading && !stats) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-[#9b9b99]">
        Loading telemetry & analytics...
      </div>
    );
  }

  const gemReq = stats?.byProvider?.gemini?.requests || 0;
  const opencodeReq = stats?.byProvider?.opencode?.requests || 0;
  const totalProv = Math.max(1, gemReq + opencodeReq);
  const gemPct = Math.round((gemReq / totalProv) * 100);
  const opencodePct = Math.round((opencodeReq / totalProv) * 100);

  const timeline = stats?.timeline || [];
  const maxHourReq = Math.max(1, ...timeline.map((b) => b.requests));
  const sysHistory = stats?.system?.history || [];

  return (
    <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 overflow-y-auto workspace-scroll space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif-display text-2xl text-[#ececec]">
            System Telemetry & Usage Statistics
          </h2>
          <p className="text-xs text-[#9b9b99] mt-0.5">
            Live host resource metrics, model routing distribution, and Obsidian memory footprint
          </p>
        </div>
        <button
          onClick={fetchStats}
          className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#282827] hover:bg-[#353533] text-[#ececec] text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard
          icon={MessageSquare}
          label="Total Requests"
          value={stats?.totalRequests ?? 0}
          sub={`${stats?.chatRequests ?? 0} chat · ${stats?.scheduledRuns ?? 0} sched`}
        />
        <KpiCard
          icon={Mic}
          label="Voice Queries"
          value={stats?.voiceRequests ?? 0}
          sub={`${stats?.ttsRequests ?? 0} ElevenLabs TTS`}
        />
        <KpiCard
          icon={Activity}
          label="Total Tokens"
          value={(stats?.totalTokens ?? 0).toLocaleString()}
          sub="Prompt + completion"
        />
        <KpiCard
          icon={Clock}
          label="Avg Latency"
          value={`${stats?.avgLatencyMs ?? 0}ms`}
          sub="Across all models"
        />
        <KpiCard
          icon={Database}
          label="Obsidian Notes"
          value={stats?.memoryNoteCount ?? 0}
          sub="Persistent vault"
        />
        <KpiCard
          icon={Cpu}
          label="Tasks Done"
          value={`${stats?.tasksDone ?? 0}/${stats?.tasksTotal ?? 0}`}
          sub={`${stats?.schedulesActive ?? 0} active schedules`}
        />
      </div>

      {/* Provider Split + 24h Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 workspace-card p-4 space-y-4 min-w-0 overflow-hidden">
          <h3 className="text-sm font-medium text-[#ececec]">
            Provider Routing Distribution
          </h3>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs mb-1">
                <span className="text-[#d4d4d2] truncate">OpenCode (Heavy / Cloud)</span>
                <span className="text-[#f0a58d] font-mono shrink-0">
                  {opencodeReq} req ({opencodePct}%)
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[#1b1b1a] border border-white/[0.06] overflow-hidden">
                <div
                  className="h-full bg-[#d97757] rounded-full"
                  style={{ width: `${opencodePct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 text-xs mb-1">
                <span className="text-[#d4d4d2] truncate">Gemini API (Small / Direct)</span>
                <span className="text-emerald-300 font-mono shrink-0">
                  {gemReq} req ({gemPct}%)
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[#1b1b1a] border border-white/[0.06] overflow-hidden">
                <div
                  className="h-full bg-emerald-400 rounded-full"
                  style={{ width: `${gemPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Live Host Sparklines */}
          <div className="pt-3 border-t border-white/[0.08] grid grid-cols-2 gap-3">
            <div className="min-w-0 overflow-hidden">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9b9b99]">
                <span className="truncate">Live CPU</span>
                <span className="font-mono text-[#ececec] shrink-0">{stats?.system?.cpu ?? 0}%</span>
              </div>
              <MiniSparkline points={sysHistory.map((p) => p.cpu)} color="#d97757" />
            </div>
            <div className="min-w-0 overflow-hidden">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9b9b99]">
                <span className="truncate">Live RAM</span>
                <span className="font-mono text-[#ececec] shrink-0">{stats?.system?.ram ?? 0}%</span>
              </div>
              <MiniSparkline points={sysHistory.map((p) => p.ram)} color="#34d399" />
            </div>
          </div>
        </div>

        {/* 24-hour Activity Bar Chart */}
        <div className="lg:col-span-7 workspace-card p-4 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-medium text-[#ececec] truncate">
              24-Hour Interaction Timeline
            </h3>
            <span className="text-[11px] text-[#8e8e8b] shrink-0">Requests / hour</span>
          </div>

          <div className="flex items-stretch gap-1 sm:gap-1.5 h-36 pt-1 overflow-hidden">
            {timeline.map((b, idx) => {
              const hPct = Math.max(4, Math.min(100, Math.round((b.requests / maxHourReq) * 100)));
              const showLabel = idx % 3 === 0;
              return (
                <div
                  key={b.key}
                  title={`${b.hour}: ${b.requests} requests, ${b.tokens} tokens`}
                  className="flex-1 min-w-0 flex flex-col items-center h-full group"
                >
                  <div className="flex-1 w-full flex items-end min-h-0">
                    <div
                      className="w-full rounded-t bg-[#d97757]/60 group-hover:bg-[#d97757] transition-all"
                      style={{ height: `${b.requests === 0 ? 4 : hPct}%` }}
                    />
                  </div>
                  <span className="h-4 mt-1 flex items-center justify-center text-[9px] font-mono text-[#7c7c7a] leading-none whitespace-nowrap">
                    {showLabel ? b.hour.slice(0, 2) : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Model Breakdown + Recent Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 workspace-card p-4 min-w-0 overflow-hidden">
          <h3 className="text-sm font-medium text-[#ececec] mb-3">
            Model Breakdown
          </h3>
          {(stats?.models || []).length === 0 ? (
            <p className="text-xs text-[#8e8e8b] py-4">
              No model calls recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto workspace-scroll pr-1">
              {stats.models.map((m) => (
                <div
                  key={`${m.provider}:${m.model}`}
                  className="flex items-center justify-between gap-2 text-xs border-b border-white/[0.06] pb-2 min-w-0"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="text-[#ececec] truncate font-mono" title={m.model}>
                      {m.model}
                    </div>
                    <div className="text-[11px] text-[#8e8e8b] truncate">{m.provider}</div>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <div className="text-[#f0a58d]">{m.requests} req</div>
                    <div className="text-[11px] text-[#8e8e8b] whitespace-nowrap">
                      {m.tokens.toLocaleString()} tok · {m.avgLatencyMs}ms
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 workspace-card p-4 min-w-0 overflow-hidden">
          <h3 className="text-sm font-medium text-[#ececec] mb-3">
            Recent Transmission Log
          </h3>
          {(stats?.recentLogs || []).length === 0 ? (
            <p className="text-xs text-[#8e8e8b] py-4">
              No transmissions logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-60 overflow-y-auto workspace-scroll">
              <table className="w-full text-left text-xs">
                <thead className="text-[#8e8e8b] border-b border-white/[0.08]">
                  <tr>
                    <th className="py-1.5 pr-3 font-medium whitespace-nowrap">Time</th>
                    <th className="py-1.5 pr-3 font-medium whitespace-nowrap">Source</th>
                    <th className="py-1.5 pr-3 font-medium whitespace-nowrap">Model</th>
                    <th className="py-1.5 pr-3 text-right font-medium whitespace-nowrap">Tokens</th>
                    <th className="py-1.5 pr-3 text-right font-medium whitespace-nowrap">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono text-[11px]">
                  {stats.recentLogs.map((log) => (
                    <tr key={log.id} className="text-[#d4d4d2]">
                      <td className="py-1.5 pr-3 text-[#8e8e8b] whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-1.5 pr-3 uppercase whitespace-nowrap">
                        <span className="inline-block truncate max-w-[96px] align-bottom" title={log.source}>
                          {log.source}
                        </span>
                      </td>
                      <td className="py-1.5 pr-3">
                        <div className="truncate max-w-[180px]" title={`${log.provider}/${log.model}`}>
                          {log.provider}/{log.model}
                        </div>
                      </td>
                      <td className="py-1.5 pr-3 text-right whitespace-nowrap">{log.tokens}</td>
                      <td className="py-1.5 pr-3 text-right text-[#f0a58d] whitespace-nowrap">
                        {log.latencyMs}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
