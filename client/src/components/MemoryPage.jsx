import React, { useState, useEffect, useCallback } from 'react';
import { Brain, FileText, Search, Save, Plus, FolderOpen } from 'lucide-react';

export default function MemoryPage({ onMemoryEvent }) {
  const [vaultPath, setVaultPath] = useState('');
  const [notes, setNotes] = useState([]);
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState('Memory/Facts.md');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [newNoteName, setNewNoteName] = useState('');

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
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes, onMemoryEvent]);

  useEffect(() => {
    loadNoteContent(selectedPath);
  }, [selectedPath, loadNoteContent]);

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
    }
  };

  return (
    <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 overflow-hidden flex flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-orbitron text-sm sm:text-base tracking-[0.22em] text-[#9ef2ff] flex items-center gap-2">
            <Brain className="w-4 h-4 text-[#6ce5ff]" />
            OBSIDIAN PERSISTENT MEMORY VAULT
          </h2>
          <p className="text-[11px] font-mono-hud text-[#6daec2] flex items-center gap-1.5 mt-0.5">
            <FolderOpen className="w-3.5 h-3.5" />
            {vaultPath || 'Initializing vault...'}
          </p>
        </div>
        {statusMsg && (
          <span className="text-xs font-mono-hud text-emerald-300 px-2.5 py-1 rounded border border-emerald-400/30 bg-emerald-500/10">
            {statusMsg}
          </span>
        )}
      </div>

      {/* Main Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden min-h-[380px]">
        {/* Sidebar: Note Tree & Search */}
        <aside className="lg:col-span-4 hud-panel rounded-md p-3 flex flex-col gap-3 overflow-hidden">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6daec2] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search memory notes..."
              className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded pl-8 pr-3 py-1.5 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
            />
          </div>

          <form onSubmit={handleCreateNote} className="flex gap-1.5">
            <input
              type="text"
              value={newNoteName}
              onChange={(e) => setNewNoteName(e.target.value)}
              placeholder="New note name..."
              className="flex-1 bg-[#03131d] border border-[#5ce1ff]/25 rounded px-2.5 py-1 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded border border-[#6ce5ff]/50 bg-[#062a3d] text-[#b8f4ff] text-xs font-orbitron flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              NEW
            </button>
          </form>

          <div className="flex-1 overflow-y-auto space-y-1 pr-1">
            {notes.map((n) => {
              const active = n.path === selectedPath;
              return (
                <button
                  key={n.path}
                  onClick={() => loadNoteContent(n.path)}
                  className={`w-full text-left px-2.5 py-2 rounded border transition-all cursor-pointer ${
                    active
                      ? 'border-[#6ce5ff] bg-[#06293d]/80 text-[#e4f9ff]'
                      : 'border-transparent hover:border-[#5ce1ff]/25 text-[#9de8ff]/80'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-mono-hud truncate">
                    <FileText className="w-3.5 h-3.5 text-[#6ce5ff] shrink-0" />
                    <span className="truncate">{n.path}</span>
                  </div>
                  {n.snippet && (
                    <p className="text-[10px] text-[#6daec2] truncate mt-0.5 pl-5">{n.snippet}</p>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Editor */}
        <div className="lg:col-span-8 hud-panel rounded-md p-3 flex flex-col gap-2.5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#5ce1ff]/20 pb-2">
            <span className="font-mono-hud text-xs text-[#8ef2ff]">{selectedPath}</span>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1 rounded border border-[#6ce5ff]/60 bg-[#062a3d] hover:bg-[#093d57] text-[#b8f4ff] font-orbitron text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'SAVING...' : 'SAVE NOTE'}
            </button>
          </div>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="flex-1 w-full bg-[#020c14] border border-[#5ce1ff]/20 rounded p-3 text-xs sm:text-sm font-mono-hud text-[#d4f5ff] leading-relaxed focus:outline-none focus:border-[#6ce5ff] resize-none"
          />
        </div>
      </div>
    </div>
  );
}
