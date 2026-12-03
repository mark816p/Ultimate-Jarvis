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
    <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 overflow-y-auto workspace-scroll">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* LEFT COLUMN: TASKS */}
        <section className="workspace-card p-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div>
              <h2 className="font-serif-display text-xl text-[#ececec]">
                Directive Tasks
              </h2>
              <p className="text-xs text-[#9b9b99] mt-0.5">
                Synced automatically to Obsidian · Tasks/Tasks.md
              </p>
            </div>
            <div className="flex items-center gap-1 bg-[#1b1b1a] p-0.5 rounded-lg border border-white/[0.06]">
              {['all', 'pending', 'done'].map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-2.5 py-1 rounded-md text-xs capitalize cursor-pointer transition-colors ${
                    filter === f
                      ? 'bg-[#353533] text-[#ececec] font-medium'
                      : 'text-[#9b9b99] hover:text-[#ececec]'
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
              className="flex-1 bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-[#ececec] focus:outline-none"
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-[#ececec] focus:outline-none"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-[#d97757] hover:bg-[#e28567] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>

          <div className="space-y-2 max-h-[460px] overflow-y-auto workspace-scroll pr-1">
            {filteredTasks.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#8e8e8b]">
                No tasks in this view.
              </div>
            ) : (
              filteredTasks.map((task) => {
                const isDone = task.status === 'done';
                return (
                  <div
                    key={task.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-all ${
                      isDone
                        ? 'border-white/[0.05] bg-[#1e1e1d] opacity-60'
                        : 'border-white/[0.08] bg-[#222220]'
                    }`}
                  >
                    <button
                      onClick={() => toggleTask(task)}
                      className="flex items-center gap-3 text-left flex-1 cursor-pointer"
                    >
                      {isDone ? (
                        <CheckSquare className="w-4 h-4 text-[#d97757] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-[#8e8e8b] shrink-0" />
                      )}
                      <span
                        className={`text-sm ${
                          isDone ? 'line-through text-[#8e8e8b]' : 'text-[#ececec]'
                        }`}
                      >
                        {task.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {task.dueDate && (
                        <span className="text-[11px] font-mono text-[#9b9b99]">
                          {task.dueDate}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] uppercase ${priorityBadge(
                          task.priority
                        )}`}
                      >
                        {task.priority}
                      </span>
                      <button
                        onClick={() => removeTask(task.id)}
                        className="text-[#8e8e8b] hover:text-rose-400 cursor-pointer p-1"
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
        <section className="workspace-card p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <div>
              <h2 className="font-serif-display text-xl text-[#ececec] flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-[#d97757]" />
                Scheduled Automations
              </h2>
              <p className="text-xs text-[#9b9b99] mt-0.5">
                Autonomous J.A.R.V.I.S. prompts executed on schedule & logged to Obsidian
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAddSchedule}
            className="rounded-xl border border-white/[0.08] bg-[#21211f] p-3.5 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={schedName}
                onChange={(e) => setSchedName(e.target.value)}
                placeholder="Schedule name (e.g. Morning Briefing)"
                className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
              />
              <select
                value={schedProvider}
                onChange={(e) => setSchedProvider(e.target.value)}
                className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] focus:outline-none"
              >
                <option value="auto">Provider: Auto-Route</option>
                <option value="gemini">Provider: Gemini API (Fast)</option>
                <option value="opencode">Provider: OpenCode (Heavy)</option>
              </select>
            </div>

            <textarea
              rows={2}
              value={schedPrompt}
              onChange={(e) => setSchedPrompt(e.target.value)}
              placeholder="Instruction prompt for J.A.R.V.I.S. to execute..."
              className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
            />

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={schedType}
                onChange={(e) => setSchedType(e.target.value)}
                className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] focus:outline-none"
              >
                <option value="interval">Every N Minutes</option>
                <option value="daily">Daily Time</option>
                <option value="once">One-Time</option>
              </select>

              {schedType === 'interval' && (
                <div className="flex items-center gap-1.5 text-xs text-[#d4d4d2]">
                  <span>Every</span>
                  <input
                    type="number"
                    min={1}
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(e.target.value)}
                    className="w-20 bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2 py-1 text-xs text-[#ececec]"
                  />
                  <span>min</span>
                </div>
              )}

              {schedType === 'daily' && (
                <input
                  type="time"
                  value={dailyTime}
                  onChange={(e) => setDailyTime(e.target.value)}
                  className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1 text-xs text-[#ececec]"
                />
              )}

              {schedType === 'once' && (
                <input
                  type="datetime-local"
                  value={runAt}
                  onChange={(e) => setRunAt(e.target.value)}
                  className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1 text-xs text-[#ececec]"
                />
              )}

              <button
                type="submit"
                className="ml-auto px-3.5 py-1.5 rounded-lg bg-[#d97757] hover:bg-[#e28567] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Schedule
              </button>
            </div>
          </form>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto workspace-scroll pr-1">
            {schedules.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#8e8e8b]">
                No scheduled automations configured.
              </div>
            ) : (
              schedules.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-white/[0.08] bg-[#222220] p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            s.enabled ? 'bg-emerald-400' : 'bg-[#6f6f6d]'
                          }`}
                        />
                        <span className="text-sm font-medium text-[#ececec]">
                          {s.name}
                        </span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#1b1b1a] border border-white/[0.06] text-[#b4b4b2]">
                          {s.scheduleType === 'interval'
                            ? `Every ${s.intervalMinutes}m`
                            : s.scheduleType === 'daily'
                            ? `Daily @ ${s.dailyTime}`
                            : 'Once'}
                        </span>
                      </div>
                      <p className="text-xs text-[#9b9b99] mt-1">{s.prompt}</p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => runNow(s.id)}
                        disabled={runningId === s.id}
                        title="Run Now"
                        className="px-2.5 py-1 rounded-lg bg-[#353533] hover:bg-[#40403e] text-xs text-[#ececec] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3 h-3 text-[#d97757]" />
                        {runningId === s.id ? 'Running' : 'Run'}
                      </button>
                      <button
                        onClick={() => toggleSchedule(s)}
                        title={s.enabled ? 'Pause' : 'Enable'}
                        className="p-1.5 rounded-lg border border-white/[0.08] text-[#b4b4b2] hover:text-white cursor-pointer"
                      >
                        {s.enabled ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => removeSchedule(s.id)}
                        className="p-1.5 text-[#8e8e8b] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8e8e8b]">
                    <span>
                      Next:{' '}
                      {s.nextRunAt ? new Date(s.nextRunAt).toLocaleString() : 'Paused / Done'}
                    </span>
                    {s.lastResult && (
                      <button
                        onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}
                        className="flex items-center gap-1 text-[#d97757] hover:underline cursor-pointer"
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
                    <div className="mt-2 rounded-lg bg-[#161615] border border-white/[0.08] p-3 text-xs text-[#d4d4d2] whitespace-pre-wrap max-h-40 overflow-y-auto workspace-scroll">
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
