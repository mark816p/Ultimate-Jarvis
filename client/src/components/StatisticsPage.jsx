import React, { useState, useEffect, useCallback } from 'react';
import { Activity, Cpu, Database, MessageSquare, Mic, Clock, RefreshCw } from 'lucide-react';

function KpiCard({ icon: Icon, label, value, sub }) {
  return (
    <div className="workspace-card p-4 flex flex-col justify-between">
      <div className="flex items-center justify-between text-[#9b9b99] mb-2">
        <span className="text-[11px] font-medium tracking-wide">{label}</span>
        <Icon className="w-4 h-4 text-[#d97757]" />
      </div>
      <div className="font-serif-display text-2xl sm:text-3xl text-[#ececec]">{value}</div>
      {sub && <div className="text-[11px] text-[#8e8e8b] mt-1">{sub}</div>}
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
      const y = (h - (Math.min(max, Math.max(0, v)) / max) * (h - 6) - 3).toFixed(1);
      return `${i === 0 ? 'M' : 'L'}${x},${y}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14 overflow-visible">
      <path d={path} fill="none" stroke={color} strokeWidth="2" />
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
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-serif-display text-2xl text-[#ececec]">
            System Telemetry & Usage Statistics
          </h2>
          <p className="text-xs text-[#9b9b99] mt-0.5">
            Live host resource metrics, model routing distribution, and Obsidian memory footprint
          </p>
        </div>
        <button
          onClick={fetchStats}
          className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#282827] hover:bg-[#353533] text-[#ececec] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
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
        <div className="lg:col-span-5 workspace-card p-4 space-y-4">
          <h3 className="text-sm font-medium text-[#ececec]">
            Provider Routing Distribution
          </h3>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[#d4d4d2]">OpenCode (Heavy / Cloud)</span>
                <span className="text-[#f0a58d] font-mono">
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
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[#d4d4d2]">Gemini API (Small / Direct)</span>
                <span className="text-emerald-300 font-mono">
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
            <div>
              <div className="flex justify-between text-[11px] text-[#9b9b99]">
                <span>Live CPU</span>
                <span className="font-mono text-[#ececec]">{stats?.system?.cpu ?? 0}%</span>
              </div>
              <MiniSparkline points={sysHistory.map((p) => p.cpu)} color="#d97757" />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-[#9b9b99]">
                <span>Live RAM</span>
                <span className="font-mono text-[#ececec]">{stats?.system?.ram ?? 0}%</span>
              </div>
              <MiniSparkline points={sysHistory.map((p) => p.ram)} color="#34d399" />
            </div>
          </div>
        </div>

        {/* 24-hour Activity Bar Chart */}
        <div className="lg:col-span-7 workspace-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-[#ececec]">
              24-Hour Interaction Timeline
            </h3>
            <span className="text-[11px] text-[#8e8e8b]">Requests / hour</span>
          </div>

          <div className="flex items-end gap-1.5 h-36 pt-2">
            {timeline.map((b) => {
              const hPct = Math.max(4, Math.round((b.requests / maxHourReq) * 100));
              return (
                <div
                  key={b.key}
                  title={`${b.hour}: ${b.requests} requests, ${b.tokens} tokens`}
                  className="flex-1 flex flex-col items-center justify-end h-full group"
                >
                  <div
                    className="w-full rounded-t bg-[#d97757]/60 group-hover:bg-[#d97757] transition-all"
                    style={{ height: `${b.requests === 0 ? 3 : hPct}%` }}
                  />
                  <span className="mt-1 text-[9px] font-mono text-[#7c7c7a] hidden sm:block">
                    {b.hour.slice(0, 2)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Model Breakdown + Recent Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 workspace-card p-4">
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
                  className="flex items-center justify-between text-xs border-b border-white/[0.06] pb-2"
                >
                  <div className="truncate pr-2">
                    <div className="text-[#ececec] truncate font-mono">{m.model}</div>
                    <div className="text-[11px] text-[#8e8e8b]">{m.provider}</div>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <div className="text-[#f0a58d]">{m.requests} req</div>
                    <div className="text-[11px] text-[#8e8e8b]">
                      {m.tokens.toLocaleString()} tok · {m.avgLatencyMs}ms
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 workspace-card p-4">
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
                    <th className="py-1.5 pr-2 font-medium">Time</th>
                    <th className="py-1.5 pr-2 font-medium">Source</th>
                    <th className="py-1.5 pr-2 font-medium">Model</th>
                    <th className="py-1.5 pr-2 text-right font-medium">Tokens</th>
                    <th className="py-1.5 text-right font-medium">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono text-[11px]">
                  {stats.recentLogs.map((log) => (
                    <tr key={log.id} className="text-[#d4d4d2]">
                      <td className="py-1.5 pr-2 text-[#8e8e8b]">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-1.5 pr-2 uppercase">{log.source}</td>
                      <td className="py-1.5 pr-2 truncate max-w-[200px]">
                        {log.provider}/{log.model}
                      </td>
                      <td className="py-1.5 pr-2 text-right">{log.tokens}</td>
                      <td className="py-1.5 text-right text-[#f0a58d]">{log.latencyMs}ms</td>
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
