import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Brain, FileText, Search, Save, Plus, FolderOpen } from 'lucide-react';

function getTodayLogPath() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `Daily/${y}-${m}-${day}.md`;
}

export default function MemoryPage({ onMemoryEvent }) {
  const [vaultPath, setVaultPath] = useState('');
  const [notes, setNotes] = useState([]);
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState('Memory/Conversation-Memory.md');
  const [content, setContent] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [newNoteName, setNewNoteName] = useState('');
  const isDirtyRef = useRef(false);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  const loadNotes = useCallback(async () => {
    const url = query.trim()
      ? `/api/memory/search?q=${encodeURIComponent(query.trim())}`
      : '/api/memory/notes';
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (data.vaultPath) setVaultPath(data.vaultPath);
      setNotes(data.notes || []);
    }
  }, [query]);

  const loadNoteContent = useCallback(async (notePath) => {
    if (!notePath) return;
    const res = await fetch(`/api/memory/note?path=${encodeURIComponent(notePath)}`);
    if (res.ok) {
      const data = await res.json();
      setSelectedPath(data.path);
      setContent(data.content);
      setIsDirty(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();
    if (!isDirtyRef.current) {
      loadNoteContent(selectedPath);
    }
  }, [loadNotes, loadNoteContent, onMemoryEvent, selectedPath]);

  const handleSave = async () => {
    if (!selectedPath) return;
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await fetch('/api/memory/note', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: selectedPath, content }),
      });
      if (res.ok) {
        setIsDirty(false);
        setStatusMsg('Saved to Obsidian vault');
        loadNotes();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNote = async (e) => {
    e.preventDefault();
    const raw = newNoteName.trim();
    if (!raw) return;
    const target = raw.includes('/') ? raw : `Knowledge/${raw}`;
    const res = await fetch('/api/memory/note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: target,
        content: `# ${raw.replace(/\.md$/i, '')}\n\n`,
      }),
    });
    if (res.ok) {
      const created = await res.json();
      setNewNoteName('');
      await loadNotes();
      setSelectedPath(created.path);
      setContent(created.content);
      setIsDirty(false);
    }
  };

  const pinnedNotes = [
    { label: 'Conversation Digest', path: 'Memory/Conversation-Memory.md' },
    { label: 'Facts', path: 'Memory/Facts.md' },
    { label: 'User Profile', path: 'Profile/User-Profile.md' },
    { label: "Today's Log", path: getTodayLogPath() },
  ];

  return (
    <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 overflow-hidden flex flex-col gap-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif-display text-2xl text-[#ececec] flex items-center gap-2.5">
            <Brain className="w-5 h-5 text-[#d97757]" />
            Obsidian Persistent Memory Vault
          </h2>
          <p className="text-xs text-[#9b9b99] flex items-center gap-1.5 mt-0.5 font-mono">
            <FolderOpen className="w-3.5 h-3.5" />
            {vaultPath || 'Initializing vault...'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {pinnedNotes.map((pn) => (
            <button
              key={pn.path}
              type="button"
              onClick={() => loadNoteContent(pn.path)}
              className={`px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                selectedPath === pn.path
                  ? 'border-[#d97757]/60 bg-[#353533] text-[#ececec]'
                  : 'border-white/[0.08] bg-[#282827] text-[#9b9b99] hover:text-[#ececec]'
              }`}
            >
              {pn.label}
            </button>
          ))}
          {statusMsg && (
            <span className="text-xs text-emerald-300 px-3 py-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10">
              {statusMsg}
            </span>
          )}
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden min-h-[380px]">
        {/* Sidebar: Note Tree & Search */}
        <aside className="lg:col-span-4 workspace-card p-3.5 flex flex-col gap-3 overflow-hidden">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8e8e8b] absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search memory notes..."
              className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
            />
          </div>

          <form onSubmit={handleCreateNote} className="flex gap-1.5">
            <input
              type="text"
              value={newNoteName}
              onChange={(e) => setNewNoteName(e.target.value)}
              placeholder="New note name..."
              className="flex-1 bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#d97757] hover:bg-[#e28567] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </form>

          <div className="flex-1 overflow-y-auto workspace-scroll space-y-1 pr-1">
            {notes.map((n) => {
              const active = n.path === selectedPath;
              return (
                <button
                  key={n.path}
                  onClick={() => loadNoteContent(n.path)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg border transition-all cursor-pointer ${
                    active
                      ? 'border-[#d97757]/50 bg-[#353533] text-[#ececec]'
                      : 'border-transparent hover:bg-[#232322] text-[#c5c5c2]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-mono truncate">
                    <FileText className="w-3.5 h-3.5 text-[#d97757] shrink-0" />
                    <span className="truncate">{n.path}</span>
                  </div>
                  {n.snippet && (
                    <p className="text-[11px] text-[#8e8e8b] truncate mt-0.5 pl-5">{n.snippet}</p>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Editor */}
        <div className="lg:col-span-8 workspace-card p-3.5 flex flex-col gap-2.5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
            <span className="font-mono text-xs text-[#d4d4d2]">
              {selectedPath}
              {isDirty ? ' (unsaved edits)' : ''}
            </span>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg bg-[#d97757] hover:bg-[#e28567] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Note'}
            </button>
          </div>
          <textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setIsDirty(true);
            }}
            className="flex-1 w-full bg-[#181817] border border-white/[0.08] rounded-lg p-3.5 text-xs sm:text-sm font-mono text-[#e5e5e3] leading-relaxed focus:outline-none focus:border-[#d97757] resize-none workspace-scroll"
          />
        </div>
      </div>
    </div>
  );
}
