import React, { useState, useEffect, useCallback } from 'react';
import {
  Plug,
  Wrench,
  Sparkles,
  Plus,
  Trash2,
  Power,
  Pin,
  Search,
  Save,
  Play,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export default function McpSkillsPage({ onToolEvent }) {
  const [subTab, setSubTab] = useState('mcp'); // 'mcp' | 'skills'

  // --- MCP State ---
  const [servers, setServers] = useState([]);
  const [name, setName] = useState('');
  const [transport, setTransport] = useState('stdio');
  const [command, setCommand] = useState('npx');
  const [args, setArgs] = useState('');
  const [url, setUrl] = useState('');
  const [envJson, setEnvJson] = useState('{}');
  const [mcpError, setMcpError] = useState('');
  const [busyServerId, setBusyServerId] = useState(null);
  const [expandedServerId, setExpandedServerId] = useState(null);
  const [testToolState, setTestToolState] = useState({}); // { key: { argsJson, output } }

  // --- Skills State ---
  const [skills, setSkills] = useState([]);
  const [skillFilter, setSkillFilter] = useState('all'); // 'all' | 'workspace' | 'local'
  const [skillQuery, setSkillQuery] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editBody, setEditBody] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [skillMsg, setSkillMsg] = useState('');

  const loadMcp = useCallback(async () => {
    const res = await fetch('/api/mcp/servers');
    if (res.ok) {
      const data = await res.json();
      setServers(data.servers || []);
    }
  }, []);

  const loadSkills = useCallback(async () => {
    const res = await fetch('/api/skills');
    if (res.ok) {
      const data = await res.json();
      const list = data.skills || [];
      setSkills(list);
      if (!selectedSkillId && list.length > 0) {
        const first = list[0];
        setSelectedSkillId(first.id);
        setEditName(first.name);
        setEditDesc(first.description);
        setEditBody(first.body);
      }
    }
  }, [selectedSkillId]);

  useEffect(() => {
    loadMcp();
    loadSkills();
  }, [loadMcp, loadSkills, onToolEvent]);

  // --- MCP Handlers ---
  const handleAddServer = async (e) => {
    e.preventDefault();
    setMcpError('');
    let parsedEnv = {};
    try {
      parsedEnv = envJson.trim() ? JSON.parse(envJson) : {};
    } catch {
      setMcpError('Env JSON must be valid JSON.');
      return;
    }

    const res = await fetch('/api/mcp/servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        transport,
        command,
        args,
        url,
        env: parsedEnv,
        autoConnect: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMcpError(data.error || 'Failed adding MCP server');
      return;
    }
    setName('');
    setArgs('');
    setUrl('');
    loadMcp();
  };

  const applyPreset = (preset) => {
    if (preset === 'filesystem') {
      setName('Workspace Filesystem');
      setTransport('stdio');
      setCommand('npx');
      setArgs('-y @modelcontextprotocol/server-filesystem C:\\Users\\kinja\\.gemini\\antigravity\\scratch\\jarvis');
    } else if (preset === 'memory') {
      setName('Knowledge Graph Memory');
      setTransport('stdio');
      setCommand('npx');
      setArgs('-y @modelcontextprotocol/server-memory');
    }
  };

  const toggleConnect = async (srv) => {
    setBusyServerId(srv.id);
    setMcpError('');
    try {
      const action = srv.status === 'connected' ? 'disconnect' : 'connect';
      const res = await fetch(`/api/mcp/servers/${srv.id}/${action}`, { method: 'POST' });
      if (!res.ok) {
        const d = await res.json();
        setMcpError(d.error || 'Connection error');
      }
      await loadMcp();
    } finally {
      setBusyServerId(null);
    }
  };

  const handleDeleteServer = async (id) => {
    await fetch(`/api/mcp/servers/${id}`, { method: 'DELETE' });
    loadMcp();
  };

  const handleTestTool = async (serverId, toolName) => {
    const key = `${serverId}:${toolName}`;
    const entry = testToolState[key] || { argsJson: '{}' };
    let parsedArgs = {};
    try {
      parsedArgs = entry.argsJson?.trim() ? JSON.parse(entry.argsJson) : {};
    } catch {
      setTestToolState((prev) => ({
        ...prev,
        [key]: { ...entry, output: 'Invalid JSON arguments.' },
      }));
      return;
    }

    const res = await fetch('/api/mcp/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverId, toolName, args: parsedArgs }),
    });
    const data = await res.json();
    setTestToolState((prev) => ({
      ...prev,
      [key]: { ...entry, output: res.ok ? data.text : `Error: ${data.error}` },
    }));
  };

  // --- Skills Handlers ---
  const selectSkill = (s) => {
    setSelectedSkillId(s.id);
    setEditName(s.name);
    setEditDesc(s.description);
    setEditBody(s.body);
    setSkillMsg('');
  };

  const handleToggleSkillState = async (s, patch) => {
    const res = await fetch(`/api/skills/${encodeURIComponent(s.id)}/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) loadSkills();
  };

  const handleSaveSkill = async () => {
    if (!selectedSkillId) return;
    const current = skills.find((s) => s.id === selectedSkillId);
    if (!current || current.source !== 'workspace') return;
    const res = await fetch(`/api/skills/${encodeURIComponent(current.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editName, description: editDesc, body: editBody }),
    });
    if (res.ok) {
      setSkillMsg('Skill saved');
      loadSkills();
    }
  };

  const handleCreateSkill = async (e) => {
    e.preventDefault();
    const clean = newSlug.trim();
    if (!clean) return;
    const res = await fetch('/api/skills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug: clean,
        name: clean,
        description: 'Custom J.A.R.V.I.S. skill',
        body: `# ${clean}\n\nProvide clear instructions for J.A.R.V.I.S. when this skill is active.`,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setNewSlug('');
      await loadSkills();
      if (d.skill) selectSkill(d.skill);
    }
  };

  const handleDeleteSkill = async (s) => {
    await fetch(`/api/skills/${encodeURIComponent(s.id)}`, { method: 'DELETE' });
    setSelectedSkillId(null);
    loadSkills();
  };

  const filteredSkills = skills.filter((s) => {
    if (skillFilter !== 'all' && s.source !== skillFilter) return false;
    if (!skillQuery.trim()) return true;
    const q = skillQuery.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.slug.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
    );
  });

  const activeSkillObj = skills.find((s) => s.id === selectedSkillId);

  return (
    <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 overflow-y-auto lg:overflow-hidden flex flex-col gap-3">
      {/* Header + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-orbitron text-sm sm:text-base tracking-[0.22em] text-[#9ef2ff] flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#6ce5ff]" />
            MCP SERVERS & CAPABILITY SKILLS
          </h2>
          <p className="text-[11px] font-mono-hud text-[#6daec2]">
            Connect external Model Context Protocol tools and toggle modular SKILL.md workflows
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSubTab('mcp')}
            className={`px-3 py-1.5 rounded text-xs font-orbitron tracking-[0.16em] flex items-center gap-1.5 cursor-pointer ${
              subTab === 'mcp'
                ? 'bg-[#5ce1ff]/20 border border-[#6ce5ff] text-[#b4f4ff]'
                : 'border border-[#5ce1ff]/25 text-[#7ab8cc]'
            }`}
          >
            <Plug className="w-3.5 h-3.5" />
            MCP SERVERS ({servers.filter((s) => s.status === 'connected').length})
          </button>
          <button
            onClick={() => setSubTab('skills')}
            className={`px-3 py-1.5 rounded text-xs font-orbitron tracking-[0.16em] flex items-center gap-1.5 cursor-pointer ${
              subTab === 'skills'
                ? 'bg-[#5ce1ff]/20 border border-[#6ce5ff] text-[#b4f4ff]'
                : 'border border-[#5ce1ff]/25 text-[#7ab8cc]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            SKILLS ({skills.filter((s) => s.enabled).length})
          </button>
        </div>
      </div>

      {/* MCP SERVERS PANEL */}
      {subTab === 'mcp' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 lg:overflow-hidden">
          <form
            onSubmit={handleAddServer}
            className="lg:col-span-5 hud-panel rounded-md p-4 space-y-3 h-fit"
          >
            <div className="flex items-center justify-between border-b border-[#5ce1ff]/20 pb-2">
              <span className="font-orbitron text-xs tracking-[0.18em] text-[#9ef2ff]">
                REGISTER MCP SERVER
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('filesystem')}
                  className="px-2 py-0.5 rounded border border-[#5ce1ff]/30 text-[10px] font-mono-hud text-[#8ad8ee] hover:border-[#6ce5ff] cursor-pointer"
                >
                  + Filesystem
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('memory')}
                  className="px-2 py-0.5 rounded border border-[#5ce1ff]/30 text-[10px] font-mono-hud text-[#8ad8ee] hover:border-[#6ce5ff] cursor-pointer"
                >
                  + Memory
                </button>
              </div>
            </div>

            {mcpError && (
              <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-400/30 rounded px-2.5 py-1.5">
                {mcpError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Server name"
                className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
              />
              <select
                value={transport}
                onChange={(e) => setTransport(e.target.value)}
                className="bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#c8f3ff] font-mono-hud"
              >
                <option value="stdio">Transport: stdio</option>
                <option value="http">Transport: Streamable HTTP</option>
              </select>
            </div>

            {transport === 'stdio' ? (
              <>
                <input
                  type="text"
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  placeholder="Command (e.g. npx, node, python)"
                  className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff] font-mono-hud focus:outline-none focus:border-[#6ce5ff]"
                />
                <input
                  type="text"
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  placeholder="Arguments (space-separated)"
                  className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff] font-mono-hud focus:outline-none focus:border-[#6ce5ff]"
                />
                <textarea
                  rows={2}
                  value={envJson}
                  onChange={(e) => setEnvJson(e.target.value)}
                  placeholder='Env JSON, e.g. {"API_KEY":"..."}'
                  className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff] font-mono-hud focus:outline-none focus:border-[#6ce5ff]"
                />
              </>
            ) : (
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="MCP Endpoint URL (https://...)"
                className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff] font-mono-hud focus:outline-none focus:border-[#6ce5ff]"
              />
            )}

            <button
              type="submit"
              className="w-full py-2 rounded border border-[#6ce5ff]/60 bg-[#062a3d] hover:bg-[#093d57] text-[#b8f4ff] font-orbitron text-xs tracking-[0.16em] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              ADD & CONNECT SERVER
            </button>
          </form>

          {/* Server List */}
          <div className="lg:col-span-7 hud-panel rounded-md p-4 flex flex-col gap-3 overflow-y-auto max-h-[540px]">
            <h3 className="font-orbitron text-xs tracking-[0.18em] text-[#9ef2ff] border-b border-[#5ce1ff]/20 pb-2">
              CONFIGURED MCP SERVERS
            </h3>

            {servers.length === 0 ? (
              <div className="text-center py-10 text-xs font-mono-hud text-[#6daec2]/75">
                No MCP servers registered yet. Add one on the left or click a preset.
              </div>
            ) : (
              servers.map((srv) => {
                const isConn = srv.status === 'connected';
                const expanded = expandedServerId === srv.id;
                return (
                  <div
                    key={srv.id}
                    className="rounded border border-[#5ce1ff]/25 bg-[#03121b]/85 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isConn
                                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                                : srv.status === 'error'
                                ? 'bg-rose-400'
                                : 'bg-slate-500'
                            }`}
                          />
                          <span className="font-orbitron text-xs text-[#b8f4ff]">{srv.name}</span>
                          <span className="text-[10px] font-mono-hud px-1.5 py-0.5 rounded bg-[#041a26] border border-[#5ce1ff]/20 text-[#7ec9de]">
                            {srv.transport} · {srv.tools?.length || 0} tools
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-hud text-[#6daec2] mt-1 truncate max-w-md">
                          {srv.transport === 'http'
                            ? srv.url
                            : `${srv.command} ${(srv.args || []).join(' ')}`}
                        </div>
                        {srv.lastError && (
                          <div className="text-[10px] text-rose-300 mt-1">{srv.lastError}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => toggleConnect(srv)}
                          disabled={busyServerId === srv.id}
                          className="px-2.5 py-1 rounded border border-[#5ce1ff]/35 text-[10px] font-orbitron text-[#9ef2ff] hover:border-[#6ce5ff] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Power className="w-3 h-3" />
                          {busyServerId === srv.id
                            ? 'WORKING'
                            : isConn
                            ? 'DISCONNECT'
                            : 'CONNECT'}
                        </button>
                        {srv.tools?.length > 0 && (
                          <button
                            onClick={() => setExpandedServerId(expanded ? null : srv.id)}
                            className="p-1.5 rounded border border-[#5ce1ff]/25 text-[#8ad8ee] cursor-pointer"
                          >
                            {expanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteServer(srv.id)}
                          className="p-1.5 text-[#7ab8cc]/60 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {expanded && srv.tools?.length > 0 && (
                      <div className="pt-2 border-t border-[#5ce1ff]/15 space-y-2">
                        {srv.tools.map((t) => {
                          const key = `${srv.id}:${t.name}`;
                          const st = testToolState[key] || { argsJson: '{}', output: '' };
                          return (
                            <div
                              key={t.name}
                              className="rounded bg-[#01090f] border border-[#5ce1ff]/20 p-2.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono-hud text-xs text-[#8ef2ff]">
                                  {t.name}
                                </span>
                                <button
                                  onClick={() => handleTestTool(srv.id, t.name)}
                                  className="px-2 py-0.5 rounded border border-[#6ce5ff]/40 bg-[#052333] text-[10px] font-orbitron text-[#9ef2ff] flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-2.5 h-2.5" />
                                  RUN TOOL
                                </button>
                              </div>
                              {t.description && (
                                <p className="text-[11px] text-[#7ab8cc]">{t.description}</p>
                              )}
                              <input
                                type="text"
                                value={st.argsJson}
                                onChange={(e) =>
                                  setTestToolState((prev) => ({
                                    ...prev,
                                    [key]: { ...st, argsJson: e.target.value },
                                  }))
                                }
                                placeholder='Tool JSON args, e.g. {"path":"."}'
                                className="w-full bg-[#03131d] border border-[#5ce1ff]/25 rounded px-2 py-1 text-[11px] font-mono-hud text-[#d4f5ff]"
                              />
                              {st.output && (
                                <pre className="text-[10px] font-mono-hud text-emerald-200 bg-[#021218] p-2 rounded max-h-32 overflow-auto whitespace-pre-wrap">
                                  {st.output}
                                </pre>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SKILLS PANEL */}
      {subTab === 'skills' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 lg:overflow-hidden min-h-[400px]">
          <aside className="lg:col-span-5 hud-panel rounded-md p-3 flex flex-col gap-2.5 overflow-hidden">
            <div className="flex gap-1">
              {[
                { id: 'all', label: 'ALL' },
                { id: 'workspace', label: 'JARVIS' },
                { id: 'local', label: 'LOCAL SYSTEM' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setSkillFilter(f.id)}
                  className={`flex-1 py-1 rounded text-[10px] font-orbitron tracking-wider cursor-pointer ${
                    skillFilter === f.id
                      ? 'bg-[#5ce1ff]/20 border border-[#6ce5ff]/60 text-[#b8f4ff]'
                      : 'border border-[#5ce1ff]/20 text-[#7ab8cc]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6daec2] absolute left-2.5 top-2" />
              <input
                type="text"
                value={skillQuery}
                onChange={(e) => setSkillQuery(e.target.value)}
                placeholder="Search skills..."
                className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded pl-8 pr-3 py-1.5 text-xs text-[#dcf6ff] focus:outline-none focus:border-[#6ce5ff]"
              />
            </div>

            <form onSubmit={handleCreateSkill} className="flex gap-1.5">
              <input
                type="text"
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="New skill slug (e.g. meeting-notes)"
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

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-[380px]">
              {filteredSkills.map((s) => {
                const selected = s.id === selectedSkillId;
                return (
                  <div
                    key={s.id}
                    onClick={() => selectSkill(s)}
                    className={`rounded border p-2.5 transition-all cursor-pointer ${
                      selected
                        ? 'border-[#6ce5ff] bg-[#06293d]/80'
                        : 'border-[#5ce1ff]/20 bg-[#03121b]/70 hover:border-[#5ce1ff]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="truncate">
                        <div className="flex items-center gap-1.5">
                          <span className="font-orbitron text-[11px] text-[#c8f4ff] truncate">
                            {s.name}
                          </span>
                          <span className="text-[9px] font-mono-hud px-1 py-0.5 rounded bg-[#020d15] text-[#6daec2]">
                            {s.source}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-hud text-[#6ce5ff]/75">
                          /{s.slug}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => handleToggleSkillState(s, { pinned: !s.pinned })}
                          title={s.pinned ? 'Unpin (keyword/slash only)' : 'Pin (always active)'}
                          className={`p-1 rounded border cursor-pointer ${
                            s.pinned
                              ? 'border-amber-400/60 text-amber-300 bg-amber-500/10'
                              : 'border-[#5ce1ff]/20 text-[#6daec2]/60'
                          }`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => handleToggleSkillState(s, { enabled: !s.enabled })}
                          className={`px-2 py-0.5 rounded border text-[9px] font-orbitron cursor-pointer ${
                            s.enabled
                              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-[#5ce1ff]/20 text-[#6daec2]/60'
                          }`}
                        >
                          {s.enabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Skill Viewer / Editor */}
          <div className="lg:col-span-7 hud-panel rounded-md p-4 flex flex-col gap-2.5 overflow-hidden">
            {!activeSkillObj ? (
              <div className="flex-1 flex items-center justify-center text-xs font-mono-hud text-[#6daec2]">
                Select a skill to inspect or edit.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5ce1ff]/20 pb-2">
                  <div>
                    <span className="font-mono-hud text-xs text-[#8ef2ff]">
                      /{activeSkillObj.slug} · {activeSkillObj.source.toUpperCase()}
                    </span>
                    {skillMsg && (
                      <span className="ml-3 text-[11px] font-mono-hud text-emerald-300">
                        {skillMsg}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {activeSkillObj.source === 'workspace' && (
                      <>
                        <button
                          onClick={handleSaveSkill}
                          className="px-3 py-1 rounded border border-[#6ce5ff]/60 bg-[#062a3d] hover:bg-[#093d57] text-[#b8f4ff] font-orbitron text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          SAVE
                        </button>
                        <button
                          onClick={() => handleDeleteSkill(activeSkillObj)}
                          className="p-1.5 rounded border border-rose-400/30 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={editName}
                    readOnly={activeSkillObj.source !== 'workspace'}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Skill Name"
                    className="bg-[#03131d] border border-[#5ce1ff]/25 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff]"
                  />
                  <input
                    type="text"
                    value={editDesc}
                    readOnly={activeSkillObj.source !== 'workspace'}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Description / trigger keywords"
                    className="bg-[#03131d] border border-[#5ce1ff]/25 rounded px-2.5 py-1.5 text-xs text-[#dcf6ff]"
                  />
                </div>

                <textarea
                  value={editBody}
                  readOnly={activeSkillObj.source !== 'workspace'}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="flex-1 min-h-[260px] w-full bg-[#020c14] border border-[#5ce1ff]/20 rounded p-3 text-xs font-mono-hud text-[#d4f5ff] leading-relaxed focus:outline-none focus:border-[#6ce5ff] resize-none"
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
