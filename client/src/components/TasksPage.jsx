import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckSquare,
  Square,
  Plus,
  Trash2,
  Clock,
  Play,
  Pause,
  CalendarClock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export default function TasksPage({ onScheduleEvent }) {
  const [tasks, setTasks] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'pending' | 'done'

  // New Task form
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');

  // New Schedule form
  const [schedName, setSchedName] = useState('');
  const [schedPrompt, setSchedPrompt] = useState('');
  const [schedType, setSchedType] = useState('interval');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [dailyTime, setDailyTime] = useState('09:00');
  const [runAt, setRunAt] = useState('');
  const [schedProvider, setSchedProvider] = useState('auto');
  const [runningId, setRunningId] = useState(null);
  const [expandedId, setExpandedId] = useState(null);

  const loadAll = useCallback(async () => {
    const [tRes, sRes] = await Promise.all([fetch('/api/tasks'), fetch('/api/schedules')]);
    if (tRes.ok) {
      const td = await tRes.json();
      setTasks(td.tasks || []);
    }
    if (sRes.ok) {
      const sd = await sRes.json();
      setSchedules(sd.schedules || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll, onScheduleEvent]);

  const handleAddTask = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: title.trim(),
        priority,
        dueDate: dueDate || null,
      }),
    });
    if (res.ok) {
      setTitle('');
      setDueDate('');
      loadAll();
    }
  };

  const toggleTask = async (task) => {
    const nextStatus = task.status === 'done' ? 'pending' : 'done';
    await fetch(`/api/tasks/${task.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    loadAll();
  };

  const removeTask = async (id) => {
    await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
    loadAll();
  };

  const handleAddSchedule = async (e) => {
    e.preventDefault();
    if (!schedName.trim() || !schedPrompt.trim()) return;
    const res = await fetch('/api/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: schedName.trim(),
        prompt: schedPrompt.trim(),
        scheduleType: schedType,
        intervalMinutes: Number(intervalMinutes) || 60,
        dailyTime,
        runAt: runAt || null,
        provider: schedProvider,
      }),
    });
    if (res.ok) {
      setSchedName('');
      setSchedPrompt('');
      loadAll();
    }
  };

  const toggleSchedule = async (sched) => {
    await fetch(`/api/schedules/${sched.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !sched.enabled }),
    });
    loadAll();
  };

  const runNow = async (id) => {
    setRunningId(id);
    try {
      await fetch(`/api/schedules/${id}/run`, { method: 'POST' });
      await loadAll();
    } finally {
      setRunningId(null);
    }
  };

  const removeSchedule = async (id) => {
    await fetch(`/api/schedules/${id}`, { method: 'DELETE' });
    loadAll();
  };

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'pending') return t.status !== 'done';
    if (filter === 'done') return t.status === 'done';
    return true;
  });

  const priorityBadge = (p) => {
    if (p === 'high') return 'text-rose-300 border-rose-400/40 bg-rose-500/10';
    if (p === 'low') return 'text-sky-300 border-sky-400/30 bg-sky-500/10';
    return 'text-amber-300 border-amber-400/35 bg-amber-500/10';
  };

  return (
    <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 overflow-y-auto">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* LEFT COLUMN: TASKS */}
        <section className="hud-panel rounded-md p-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5ce1ff]/20 pb-3">
            <div>
              <h2 className="font-orbitron text-sm tracking-[0.22em] text-[#9ef2ff]">
                DIRECTIVE TASKS
              </h2>
              <p className="text-[11px] font-mono-hud text-[#6daec2]">
                Synced automatically to Obsidian · Tasks/Tasks.md
              </p>
            </div>
            <div className="flex items-center gap-1">
              {['all', 'pending', 'done'].map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-2.5 py-1 rounded text-[10px] font-orbitron uppercase tracking-wider cursor-pointer ${
                    filter === f
                      ? 'bg-[#5ce1ff]/20 border border-[#6ce5ff]/60 text-[#b8f4ff]'
                      : 'border border-[#5ce1ff]/20 text-[#7ab8cc]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddTask} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New task directive..."
              className="flex-1 bg-[#03131d] border border-[#5ce1ff]/30 rounded px-3 py-2 text-sm text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-2 text-xs text-[#c8f3ff] font-mono-hud"
            >
              <option value="high">HIGH</option>
              <option value="medium">MEDIUM</option>
              <option value="low">LOW</option>
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-2 text-xs text-[#c8f3ff] font-mono-hud"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded border border-[#6ce5ff]/60 bg-[#062a3d] hover:bg-[#093d57] text-[#b8f4ff] font-orbitron text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              ADD
            </button>
          </form>

          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {filteredTasks.length === 0 ? (
              <div className="text-center py-8 text-xs font-mono-hud text-[#6daec2]/70">
                No tasks in this view.
              </div>
            ) : (
              filteredTasks.map((task) => {
                const isDone = task.status === 'done';
                return (
                  <div
                    key={task.id}
                    className={`flex items-center justify-between gap-3 rounded border px-3 py-2.5 transition-all ${
                      isDone
                        ? 'border-[#5ce1ff]/15 bg-[#020b12]/55 opacity-65'
                        : 'border-[#5ce1ff]/25 bg-[#03121b]/80'
                    }`}
                  >
                    <button
                      onClick={() => toggleTask(task)}
                      className="flex items-center gap-3 text-left flex-1 cursor-pointer"
                    >
                      {isDone ? (
                        <CheckSquare className="w-4 h-4 text-[#6ce5ff] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-[#7ab8cc] shrink-0" />
                      )}
                      <span
                        className={`text-sm ${
                          isDone ? 'line-through text-[#7ab8cc]' : 'text-[#dcf6ff]'
                        }`}
                      >
                        {task.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {task.dueDate && (
                        <span className="text-[10px] font-mono-hud text-[#7ab8cc]">
                          {task.dueDate}
                        </span>
                      )}
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-hud uppercase ${priorityBadge(
                          task.priority
                        )}`}
                      >
                        {task.priority}
                      </span>
                      <button
                        onClick={() => removeTask(task.id)}
                        className="text-[#7ab8cc]/60 hover:text-rose-400 cursor-pointer p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: SCHEDULED TASKS */}
        <section className="hud-panel rounded-md p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[#5ce1ff]/20 pb-3">
            <div>
              <h2 className="font-orbitron text-sm tracking-[0.22em] text-[#9ef2ff] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#6ce5ff]" />
                SCHEDULED AUTOMATIONS
              </h2>
              <p className="text-[11px] font-mono-hud text-[#6daec2]">
                Autonomous J.A.R.V.I.S. prompts executed on schedule & logged to Obsidian
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAddSchedule}
            className="rounded border border-[#5ce1ff]/20 bg-[#020d14]/75 p-3 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={schedName}
                onChange={(e) => setSchedName(e.target.value)}
                placeholder="Schedule name (e.g. Morning Briefing)"
                className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-3 py-1.5 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
              />
              <select
                value={schedProvider}
                onChange={(e) => setSchedProvider(e.target.value)}
                className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#c8f3ff] font-mono-hud"
              >
                <option value="auto">Provider: Auto-Route</option>
                <option value="gemini">Provider: Gemini API (Fast)</option>
                <option value="omniroute">Provider: OmniRoute (Heavy)</option>
              </select>
            </div>

            <textarea
              rows={2}
              value={schedPrompt}
              onChange={(e) => setSchedPrompt(e.target.value)}
              placeholder="Instruction prompt for J.A.R.V.I.S. to execute..."
              className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded px-3 py-1.5 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
            />

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={schedType}
                onChange={(e) => setSchedType(e.target.value)}
                className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#c8f3ff] font-mono-hud"
              >
                <option value="interval">Every N Minutes</option>
                <option value="daily">Daily Time</option>
                <option value="once">One-Time</option>
              </select>

              {schedType === 'interval' && (
                <div className="flex items-center gap-1.5 text-xs font-mono-hud text-[#9de8ff]">
                  <span>Every</span>
                  <input
                    type="number"
                    min={1}
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(e.target.value)}
                    className="w-20 bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2 py-1 text-xs text-[#dcf6ff]"
                  />
                  <span>min</span>
                </div>
              )}

              {schedType === 'daily' && (
                <input
                  type="time"
                  value={dailyTime}
                  onChange={(e) => setDailyTime(e.target.value)}
                  className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1 text-xs text-[#dcf6ff] font-mono-hud"
                />
              )}

              {schedType === 'once' && (
                <input
                  type="datetime-local"
                  value={runAt}
                  onChange={(e) => setRunAt(e.target.value)}
                  className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1 text-xs text-[#dcf6ff] font-mono-hud"
                />
              )}

              <button
                type="submit"
                className="ml-auto px-3.5 py-1.5 rounded border border-[#6ce5ff]/60 bg-[#062a3d] hover:bg-[#093d57] text-[#b8f4ff] font-orbitron text-[11px] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                SCHEDULE
              </button>
            </div>
          </form>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {schedules.length === 0 ? (
              <div className="text-center py-8 text-xs font-mono-hud text-[#6daec2]/70">
                No scheduled automations configured.
              </div>
            ) : (
              schedules.map((s) => (
                <div
                  key={s.id}
                  className="rounded border border-[#5ce1ff]/25 bg-[#03121b]/85 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            s.enabled
                              ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                              : 'bg-slate-500'
                          }`}
                        />
                        <span className="font-orbitron text-xs tracking-wider text-[#b8f4ff]">
                          {s.name}
                        </span>
                        <span className="text-[10px] font-mono-hud px-1.5 py-0.5 rounded bg-[#041a26] border border-[#5ce1ff]/20 text-[#7ec9de]">
                          {s.scheduleType === 'interval'
                            ? `Every ${s.intervalMinutes}m`
                            : s.scheduleType === 'daily'
                            ? `Daily @ ${s.dailyTime}`
                            : 'Once'}
                        </span>
                      </div>
                      <p className="text-xs text-[#8ad8ee]/80 mt-1">{s.prompt}</p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => runNow(s.id)}
                        disabled={runningId === s.id}
                        title="Run Now"
                        className="px-2 py-1 rounded border border-[#6ce5ff]/40 bg-[#052333] hover:bg-[#083850] text-[10px] font-orbitron text-[#9ef2ff] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3 h-3" />
                        {runningId === s.id ? 'RUNNING' : 'RUN'}
                      </button>
                      <button
                        onClick={() => toggleSchedule(s)}
                        title={s.enabled ? 'Pause' : 'Enable'}
                        className="p-1.5 rounded border border-[#5ce1ff]/25 text-[#8ad8ee] hover:border-[#6ce5ff] cursor-pointer"
                      >
                        {s.enabled ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => removeSchedule(s.id)}
                        className="p-1.5 text-[#7ab8cc]/60 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-hud text-[#6daec2]/80">
                    <span>
                      Next:{' '}
                      {s.nextRunAt ? new Date(s.nextRunAt).toLocaleString() : 'Paused / Done'}
                    </span>
                    {s.lastResult && (
                      <button
                        onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}
                        className="flex items-center gap-1 text-[#6ce5ff] hover:underline cursor-pointer"
                      >
                        Last output
                        {expandedId === s.id ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>

                  {expandedId === s.id && s.lastResult && (
                    <div className="mt-2 rounded bg-[#01090f] border border-[#5ce1ff]/20 p-2.5 text-xs text-[#cceeff] whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {s.lastResult}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
