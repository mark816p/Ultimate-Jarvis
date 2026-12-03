import React, { useState, useEffect, useCallback } from 'react';
import { Activity, Cpu, Database, MessageSquare, Mic, Clock, RefreshCw } from 'lucide-react';

function KpiCard({ icon: Icon, label, value, sub }) {
  return (
    <div className="hud-panel rounded-md p-3.5 flex flex-col justify-between">
      <div className="flex items-center justify-between text-[#7ab8cc] mb-2">
        <span className="font-orbitron text-[10px] tracking-[0.18em]">{label}</span>
        <Icon className="w-4 h-4 text-[#6ce5ff]" />
      </div>
      <div className="font-orbitron text-xl sm:text-2xl text-[#b8f4ff]">{value}</div>
      {sub && <div className="text-[10px] font-mono-hud text-[#6daec2]/80 mt-1">{sub}</div>}
    </div>
  );
}

function MiniSparkline({ points, color = '#6ce5ff', max = 100 }) {
  if (!points || points.length < 2) {
    return <div className="h-14 flex items-center text-[10px] font-mono-hud text-[#6daec2]/60">Sampling...</div>;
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
      <path d={path} fill="none" stroke={color} strokeWidth="1.8" />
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
      <div className="flex-1 flex items-center justify-center font-orbitron text-xs tracking-[0.25em] text-[#6ce5ff]">
        LOADING TELEMETRY & ANALYTICS...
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
    <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 overflow-y-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-orbitron text-sm sm:text-base tracking-[0.24em] text-[#9ef2ff]">
            SYSTEM TELEMETRY & USAGE STATISTICS
          </h2>
          <p className="text-[11px] font-mono-hud text-[#6daec2]">
            Live host resource metrics, model routing distribution, and Obsidian memory footprint
          </p>
        </div>
        <button
          onClick={fetchStats}
          className="px-3 py-1.5 rounded border border-[#5ce1ff]/30 text-[#8ad8ee] hover:border-[#6ce5ff] text-xs font-orbitron flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          REFRESH
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard
          icon={MessageSquare}
          label="TOTAL REQUESTS"
          value={stats?.totalRequests ?? 0}
          sub={`${stats?.chatRequests ?? 0} chat · ${stats?.scheduledRuns ?? 0} sched`}
        />
        <KpiCard
          icon={Mic}
          label="VOICE QUERIES"
          value={stats?.voiceRequests ?? 0}
          sub={`${stats?.ttsRequests ?? 0} ElevenLabs TTS`}
        />
        <KpiCard
          icon={Activity}
          label="TOTAL TOKENS"
          value={(stats?.totalTokens ?? 0).toLocaleString()}
          sub="Prompt + completion"
        />
        <KpiCard
          icon={Clock}
          label="AVG LATENCY"
          value={`${stats?.avgLatencyMs ?? 0}ms`}
          sub="Across all models"
        />
        <KpiCard
          icon={Database}
          label="OBSIDIAN NOTES"
          value={stats?.memoryNoteCount ?? 0}
          sub="Persistent vault"
        />
        <KpiCard
          icon={Cpu}
          label="TASKS DONE"
          value={`${stats?.tasksDone ?? 0}/${stats?.tasksTotal ?? 0}`}
          sub={`${stats?.schedulesActive ?? 0} active schedules`}
        />
      </div>

      {/* Provider Split + 24h Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 hud-panel rounded-md p-4 space-y-4">
          <h3 className="font-orbitron text-xs tracking-[0.2em] text-[#9ef2ff]">
            PROVIDER ROUTING DISTRIBUTION
          </h3>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs font-mono-hud mb-1">
                <span className="text-[#9de8ff]">OPENCODE (HEAVY / CLOUD)</span>
                <span className="text-[#6ce5ff]">
                  {opencodeReq} req ({opencodePct}%)
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[#02121b] border border-[#5ce1ff]/20 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#00a8e8] to-[#7ae9ff]"
                  style={{ width: `${opencodePct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-mono-hud mb-1">
                <span className="text-[#9de8ff]">GEMINI API (SMALL / DIRECT)</span>
                <span className="text-emerald-300">
                  {gemReq} req ({gemPct}%)
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[#02121b] border border-[#5ce1ff]/20 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-300"
                  style={{ width: `${gemPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Live Host Sparklines */}
          <div className="pt-2 border-t border-[#5ce1ff]/15 grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[10px] font-mono-hud text-[#7ab8cc]">
                <span>LIVE CPU</span>
                <span>{stats?.system?.cpu ?? 0}%</span>
              </div>
              <MiniSparkline points={sysHistory.map((p) => p.cpu)} color="#6ce5ff" />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-mono-hud text-[#7ab8cc]">
                <span>LIVE RAM</span>
                <span>{stats?.system?.ram ?? 0}%</span>
              </div>
              <MiniSparkline points={sysHistory.map((p) => p.ram)} color="#34d399" />
            </div>
          </div>
        </div>

        {/* 24-hour Activity Bar Chart */}
        <div className="lg:col-span-7 hud-panel rounded-md p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-orbitron text-xs tracking-[0.2em] text-[#9ef2ff]">
              24-HOUR INTERACTION TIMELINE
            </h3>
            <span className="text-[10px] font-mono-hud text-[#6daec2]">REQUESTS / HOUR</span>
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
                    className="w-full rounded-t bg-[#5ce1ff]/50 group-hover:bg-[#8ef2ff] transition-all"
                    style={{ height: `${b.requests === 0 ? 3 : hPct}%` }}
                  />
                  <span className="mt-1 text-[8px] font-mono-hud text-[#6daec2]/70 hidden sm:block">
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
        <div className="lg:col-span-5 hud-panel rounded-md p-4">
          <h3 className="font-orbitron text-xs tracking-[0.2em] text-[#9ef2ff] mb-3">
            MODEL BREAKDOWN
          </h3>
          {(stats?.models || []).length === 0 ? (
            <p className="text-xs font-mono-hud text-[#6daec2]/70 py-4">
              No model calls recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {stats.models.map((m) => (
                <div
                  key={`${m.provider}:${m.model}`}
                  className="flex items-center justify-between text-xs font-mono-hud border-b border-[#5ce1ff]/10 pb-2"
                >
                  <div className="truncate pr-2">
                    <div className="text-[#c8f3ff] truncate">{m.model}</div>
                    <div className="text-[10px] text-[#6daec2]">{m.provider}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[#8ef2ff]">{m.requests} req</div>
                    <div className="text-[10px] text-[#6daec2]">
                      {m.tokens.toLocaleString()} tok · {m.avgLatencyMs}ms
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 hud-panel rounded-md p-4">
          <h3 className="font-orbitron text-xs tracking-[0.2em] text-[#9ef2ff] mb-3">
            RECENT TRANSMISSION LOG
          </h3>
          {(stats?.recentLogs || []).length === 0 ? (
            <p className="text-xs font-mono-hud text-[#6daec2]/70 py-4">
              No transmissions logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-left text-[11px] font-mono-hud">
                <thead className="text-[#6daec2]/80 border-b border-[#5ce1ff]/20">
                  <tr>
                    <th className="py-1.5 pr-2">TIME</th>
                    <th className="py-1.5 pr-2">SOURCE</th>
                    <th className="py-1.5 pr-2">MODEL</th>
                    <th className="py-1.5 pr-2 text-right">TOKENS</th>
                    <th className="py-1.5 text-right">LATENCY</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#5ce1ff]/10">
                  {stats.recentLogs.map((log) => (
                    <tr key={log.id} className="text-[#cceeff]">
                      <td className="py-1.5 pr-2 text-[#6daec2]">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-1.5 pr-2 uppercase">{log.source}</td>
                      <td className="py-1.5 pr-2 truncate max-w-[200px]">
                        {log.provider}/{log.model}
                      </td>
                      <td className="py-1.5 pr-2 text-right">{log.tokens}</td>
                      <td className="py-1.5 text-right text-[#8ef2ff]">{log.latencyMs}ms</td>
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
