import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Check,
  Ban,
  FolderOpen,
  FileText,
  Plus,
  Store,
  Download,
  Link2,
  ListChecks,
} from 'lucide-react';
import { EmployeeAvatar } from './EmployeeAvatar';

export function QueueDrawer({
  open,
  onClose,
  queue = { paused: false, items: [] },
  activeTarget,
  onRefreshQueue,
}) {
  const [newMsg, setNewMsg] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const items = queue?.items || [];
  const handleTogglePause = async () => {
    setBusy(true);
    try {
      await fetch(queue.paused ? '/api/team/queue/resume' : '/api/team/queue/pause', {
        method: 'POST',
      });
      await onRefreshQueue?.();
    } finally {
      setBusy(false);
    }
  };

  const handleEnqueue = async (e) => {
    e.preventDefault();
    if (!newMsg.trim() || !activeTarget?.id) return;
    setBusy(true);
    try {
      await fetch('/api/team/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: activeTarget.type,
          targetId: activeTarget.id,
          message: newMsg.trim(),
        }),
      });
      setNewMsg('');
      await onRefreshQueue?.();
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (url, method = 'POST') => {
    setBusy(true);
    try {
      await fetch(url, { method });
      await onRefreshQueue?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#1f1f1e] border border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ListChecks className="w-4 h-4 text-[#d97757] shrink-0" />
            <h3 className="text-[14.5px] font-semibold text-white truncate">
              Crash-Safe FIFO Task Queue
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono ${
                queue.paused
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {queue.paused ? 'PAUSED' : 'ACTIVE'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={handleTogglePause}
              className="px-2.5 py-1 rounded-lg bg-[#2a2a28] hover:bg-[#353533] border border-white/10 text-xs text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {queue.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {queue.paused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction('/api/team/queue/completed', 'DELETE')}
              className="px-2.5 py-1 rounded-lg bg-[#2a2a28] hover:bg-[#353533] border border-white/10 text-xs text-[#c8c8c6] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Done
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-[#9b9b99] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleEnqueue} className="px-5 py-3 border-b border-white/[0.06] flex gap-2">
          <input
            value={newMsg}
            onChange={(e) => setNewMsg(e.target.value)}
            placeholder={`Queue background task for ${activeTarget?.label || 'active agent'}...`}
            className="flex-1 px-3 py-2 rounded-xl bg-[#161615] border border-white/10 text-xs text-white placeholder-[#7c7c7a] outline-none focus:border-[#d97757]/60"
          />
          <button
            type="submit"
            disabled={busy || !newMsg.trim()}
            className="px-3.5 py-2 rounded-xl bg-[#d97757] hover:bg-[#e58465] disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Enqueue
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-5 space-y-2.5 workspace-scroll">
          {items.length === 0 ? (
            <p className="text-xs text-[#8e8e8b] text-center py-8">
              Queue is empty. Enqueued prompts execute strictly FIFO per agent and survive server restarts.
            </p>
          ) : (
            items
              .slice()
              .reverse()
              .map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-[#161615] border border-white/[0.08] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="text-[11px] font-mono text-[#f0a58d]">
                        {item.targetType}:{item.targetId}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase ${
                          item.status === 'done'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : item.status === 'running'
                            ? 'bg-[#d97757]/25 text-[#ffd0be] animate-pulse'
                            : item.status === 'interrupted' || item.status === 'failed'
                            ? 'bg-rose-500/20 text-rose-300'
                            : item.status === 'cancelled'
                            ? 'bg-white/10 text-[#9b9b99]'
                            : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div className="text-xs text-white break-words">{item.message}</div>
                    {item.resultPreview && (
                      <div className="text-[11px] text-[#9b9b99] mt-1 line-clamp-2">
                        {item.resultPreview}
                      </div>
                    )}
                    {item.error && (
                      <div className="text-[11px] text-rose-300 mt-1">{item.error}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {['failed', 'interrupted', 'cancelled'].includes(item.status) && (
                      <button
                        type="button"
                        onClick={() => handleAction(`/api/team/queue/${item.id}/retry`)}
                        title="Retry / Resume"
                        className="p-1.5 rounded-lg bg-[#282827] hover:bg-[#353533] text-emerald-300 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {(item.status === 'queued' || item.status === 'interrupted') && (
                      <button
                        type="button"
                        onClick={() => handleAction(`/api/team/queue/${item.id}/cancel`)}
                        title="Cancel"
                        className="p-1.5 rounded-lg bg-[#282827] hover:bg-[#353533] text-rose-300 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
}

export function ApprovalInboxDrawer({
  open,
  onClose,
  approvals = { mode: 'safe', pending: [], history: [] },
  onRefreshApprovals,
}) {
  const [busyId, setBusyId] = useState(null);
  if (!open) return null;

  const setMode = async (mode) => {
    await fetch('/api/approvals/mode', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    });
    await onRefreshApprovals?.();
  };

  const resolve = async (id, allow) => {
    setBusyId(id);
    try {
      await fetch(`/api/approvals/${id}/${allow ? 'approve' : 'deny'}`, { method: 'POST' });
      await onRefreshApprovals?.();
    } finally {
      setBusyId(null);
    }
  };

  const pending = approvals?.pending || [];
  const history = approvals?.history || [];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#1f1f1e] border border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <h3 className="text-[14.5px] font-semibold text-white">
              Human-in-the-Loop Approval Inbox
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {['safe', 'strict', 'auto'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono uppercase cursor-pointer border ${
                  approvals.mode === m
                    ? 'bg-[#d97757] border-[#d97757] text-white'
                    : 'bg-[#282827] border-white/10 text-[#b4b4b2] hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
            <button
              type="button"
              onClick={onClose}
              className="ml-2 p-1 text-[#9b9b99] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 py-2 border-b border-white/[0.06] text-[11px] text-[#9b9b99]">
          <strong className="text-[#ececec]">Safe</strong> asks on destructive shell/git actions ·{' '}
          <strong className="text-[#ececec]">Strict</strong> asks on every file edit or shell call ·{' '}
          <strong className="text-[#ececec]">Auto</strong> runs autonomously.
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 workspace-scroll">
          <div>
            <div className="text-[11px] font-mono uppercase text-[#9b9b99] mb-2">
              Pending Checkpoints ({pending.length})
            </div>
            {pending.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#161615] border border-white/[0.07] text-xs text-[#8e8e8b] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                No actions awaiting approval.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pending.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl bg-[#261f1c] border border-amber-400/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        {p.agentName} · <span className="font-mono text-[#f0a58d]">{p.toolName}</span>
                      </span>
                      <span className="text-[10.5px] font-mono text-amber-300">PENDING</span>
                    </div>
                    <div className="text-xs font-mono bg-[#141413] p-2 rounded-lg text-[#ececec] break-all">
                      {p.argsPreview || p.summary}
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => resolve(p.id, false)}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-xs text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Deny
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => resolve(p.id, true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {history.length > 0 && (
            <div>
              <div className="text-[11px] font-mono uppercase text-[#9b9b99] mb-2">
                Recent Decisions
              </div>
              <div className="space-y-1.5">
                {history.slice(0, 12).map((h) => (
                  <div
                    key={h.id}
                    className="px-3 py-2 rounded-lg bg-[#161615] border border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate text-[#d4d4d2]">
                      <span className="font-semibold text-white">{h.agentName}</span> ·{' '}
                      <span className="font-mono">{h.toolName}</span>
                    </span>
                    <span
                      className={`font-mono text-[10.5px] uppercase shrink-0 ${
                        h.status === 'approved' ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {h.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function WorkspaceFilesDrawer({ open, onClose, activeEmployeeId = 'manager' }) {
  const [scope, setScope] = useState('shared');
  const [data, setData] = useState({ directory: '', files: [] });
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileContent, setFileContent] = useState('');
  const [newName, setNewName] = useState('');
  const [newBody, setNewBody] = useState('');

  const refreshFiles = useCallback(async () => {
    const res = await fetch(
      `/api/team/files?scope=${scope}&agentId=${encodeURIComponent(activeEmployeeId)}`
    );
    if (res.ok) {
      setData(await res.json());
    }
  }, [scope, activeEmployeeId]);

  useEffect(() => {
    if (open) {
      setSelectedFile(null);
      setFileContent('');
      refreshFiles();
    }
  }, [open, refreshFiles]);

  if (!open) return null;

  const openFile = async (name) => {
    const res = await fetch(
      `/api/team/files/read?scope=${scope}&agentId=${encodeURIComponent(
        activeEmployeeId
      )}&name=${encodeURIComponent(name)}`
    );
    if (res.ok) {
      const f = await res.json();
      setSelectedFile(f.name);
      setFileContent(f.content || '');
    }
  };

  const handleSaveNew = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await fetch('/api/team/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope,
        agentId: activeEmployeeId,
        name: newName.trim(),
        content: newBody,
      }),
    });
    setNewName('');
    setNewBody('');
    await refreshFiles();
  };

  const handleDelete = async (name) => {
    await fetch(
      `/api/team/files?scope=${scope}&agentId=${encodeURIComponent(
        activeEmployeeId
      )}&name=${encodeURIComponent(name)}`,
      { method: 'DELETE' }
    );
    if (selectedFile === name) {
      setSelectedFile(null);
      setFileContent('');
    }
    await refreshFiles();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-[#1f1f1e] border border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FolderOpen className="w-4 h-4 text-[#d97757]" />
            <h3 className="text-[14.5px] font-semibold text-white">
              Dedicated Workspace &amp; Shared Folder
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScope('shared')}
              className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer border ${
                scope === 'shared'
                  ? 'bg-[#d97757] border-[#d97757] text-white'
                  : 'bg-[#282827] border-white/10 text-[#b4b4b2]'
              }`}
            >
              Shared Folder
            </button>
            <button
              type="button"
              onClick={() => setScope('agent')}
              className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer border ${
                scope === 'agent'
                  ? 'bg-[#d97757] border-[#d97757] text-white'
                  : 'bg-[#282827] border-white/10 text-[#b4b4b2]'
              }`}
            >
              Agent ({activeEmployeeId})
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-1 p-1 text-[#9b9b99] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 py-2 border-b border-white/[0.06] text-[11px] font-mono text-[#8e8e8b] truncate">
          {data.directory}
        </div>

        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
          <div className="md:col-span-5 border-r border-white/[0.08] p-4 overflow-y-auto space-y-2 workspace-scroll">
            {(data.files || []).length === 0 ? (
              <p className="text-xs text-[#8e8e8b] py-4">No files stored here yet.</p>
            ) : (
              data.files.map((f) => (
                <div
                  key={f.name}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                    selectedFile === f.name
                      ? 'bg-[#2d2927] border-[#d97757]/60 text-white'
                      : 'bg-[#161615] border-white/[0.07] text-[#d4d4d2]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openFile(f.name)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#d97757] shrink-0" />
                    <span className="truncate font-mono">{f.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(f.name)}
                    className="p-1 text-[#8e8e8b] hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="md:col-span-7 p-4 overflow-y-auto space-y-3 workspace-scroll">
            {selectedFile ? (
              <div className="space-y-2">
                <div className="text-xs font-mono text-[#f0a58d]">{selectedFile}</div>
                <pre className="p-3 rounded-xl bg-[#141413] border border-white/[0.08] text-xs font-mono text-[#e4e4e2] whitespace-pre-wrap break-words max-h-60 overflow-y-auto">
                  {fileContent}
                </pre>
              </div>
            ) : (
              <form onSubmit={handleSaveNew} className="space-y-2.5">
                <div className="text-xs font-medium text-white">Create Shared / Workspace File</div>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Filename (e.g. architecture-notes.md)"
                  className="w-full px-3 py-2 rounded-xl bg-[#141413] border border-white/10 text-xs text-white font-mono outline-none focus:border-[#d97757]/60"
                />
                <textarea
                  rows={5}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="File content..."
                  className="w-full px-3 py-2 rounded-xl bg-[#141413] border border-white/10 text-xs text-white font-mono outline-none focus:border-[#d97757]/60"
                />
                <button
                  type="submit"
                  disabled={!newName.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#d97757] hover:bg-[#e58465] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                >
                  Save File
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function MarketplaceModal({ open, onClose, onRefreshTeam, onInstalledSkill }) {
  const [tab, setTab] = useState('agents');
  const [catalog, setCatalog] = useState({ agents: [], skills: [] });
  const [importUrl, setImportUrl] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (!open) return;
    setStatusMsg('');
    fetch('/api/marketplace')
      .then((r) => (r.ok ? r.json() : { agents: [], skills: [] }))
      .then(setCatalog)
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const installAgent = async (id) => {
    setBusyId(id);
    setStatusMsg('');
    try {
      const res = await fetch('/api/marketplace/install-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Install failed');
      await onRefreshTeam?.();
      setStatusMsg(
        data.alreadyInstalled
          ? `${data.employee.name} is already on your team.`
          : `Hired ${data.employee.name} into your workspace!`
      );
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const installSkill = async (id) => {
    setBusyId(id);
    setStatusMsg('');
    try {
      const res = await fetch('/api/marketplace/install-skill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Skill install failed');
      onInstalledSkill?.(data.skill);
      setStatusMsg(`Installed skill: ${data.skill.name}`);
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleImportUrl = async (e) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setBusyId('url');
    setStatusMsg('');
    try {
      const res = await fetch('/api/marketplace/import-skill-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: importUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'URL import failed');
      setImportUrl('');
      onInstalledSkill?.(data.skill);
      setStatusMsg(`Imported skill "${data.skill.name}" from URL!`);
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-[#1f1f1e] border border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Store className="w-4 h-4 text-[#d97757]" />
            <h3 className="text-[14.5px] font-semibold text-white">
              OpenBot Agent &amp; Skill Marketplace
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {[
              { id: 'agents', label: 'Agents Catalog' },
              { id: 'skills', label: 'Skills Catalog' },
              { id: 'import', label: 'Import URL / GitHub' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer border ${
                  tab === t.id
                    ? 'bg-[#d97757] border-[#d97757] text-white'
                    : 'bg-[#282827] border-white/10 text-[#b4b4b2] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onClose}
              className="ml-2 p-1 text-[#9b9b99] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="px-5 py-2 bg-[#2a2320] border-b border-[#d97757]/30 text-xs text-[#ffd0be]">
            {statusMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 workspace-scroll">
          {tab === 'agents' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {catalog.agents.map((a) => (
                <div
                  key={a.id}
                  className="p-4 rounded-xl bg-[#161615] border border-white/[0.08] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5">
                      <EmployeeAvatar shape={a.avatarShape} color={a.color} size={30} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{a.name}</div>
                        <div className="text-[11px] text-[#f0a58d] truncate">{a.role}</div>
                      </div>
                    </div>
                    <p className="text-xs text-[#b4b4b2] leading-relaxed">{a.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() => installAgent(a.id)}
                    className="w-full py-1.5 rounded-lg bg-[#282827] hover:bg-[#d97757] border border-white/10 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Hire Agent
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'skills' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {catalog.skills.map((s) => (
                <div
                  key={s.id}
                  className="p-4 rounded-xl bg-[#161615] border border-white/[0.08] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="text-sm font-semibold text-white">{s.name}</div>
                    <div className="text-[11px] font-mono text-[#8e8e8b]">{s.slug}/SKILL.md</div>
                    <p className="text-xs text-[#b4b4b2] leading-relaxed">{s.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => installSkill(s.id)}
                    className="w-full py-1.5 rounded-lg bg-[#282827] hover:bg-[#d97757] border border-white/10 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Install Skill
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'import' && (
            <form onSubmit={handleImportUrl} className="space-y-3 max-w-xl">
              <div className="flex items-center gap-2 text-xs text-white font-medium">
                <Link2 className="w-4 h-4 text-[#d97757]" />
                Import External SKILL.md from GitHub or HTTPS URL
              </div>
              <p className="text-xs text-[#9b9b99]">
                Paste any GitHub blob/raw link to a Markdown skill file (e.g.
                <code className="ml-1 text-[#f0a58d]">https://github.com/org/repo/blob/main/skills/my-skill/SKILL.md</code>).
              </p>
              <input
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://github.com/.../SKILL.md"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#141413] border border-white/10 text-xs text-white font-mono outline-none focus:border-[#d97757]/60"
              />
              <button
                type="submit"
                disabled={busyId === 'url' || !importUrl.trim()}
                className="px-4 py-2 rounded-xl bg-[#d97757] hover:bg-[#e58465] disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Fetch &amp; Install Skill
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
