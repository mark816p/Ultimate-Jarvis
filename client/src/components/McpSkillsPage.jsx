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

export default function McpSkillsPage({ onToolEvent, initialSubTab = 'mcp' }) {
  const [subTab, setSubTab] = useState(initialSubTab); // 'mcp' | 'skills'

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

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
    <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 overflow-y-auto lg:overflow-hidden flex flex-col gap-4">
      {/* Header + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif-display text-2xl text-[#ececec] flex items-center gap-2.5">
            <Wrench className="w-5 h-5 text-[#d97757]" />
            MCP Servers & Capability Skills
          </h2>
          <p className="text-xs text-[#9b9b99] mt-0.5">
            Connect external Model Context Protocol tools and toggle modular SKILL.md workflows
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#1b1b1a] p-1 rounded-xl border border-white/[0.08]">
          <button
            onClick={() => setSubTab('mcp')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'mcp'
                ? 'bg-[#353533] text-[#ececec]'
                : 'text-[#9b9b99] hover:text-[#ececec]'
            }`}
          >
            <Plug className="w-3.5 h-3.5 text-[#d97757]" />
            MCP Servers ({servers.filter((s) => s.status === 'connected').length})
          </button>
          <button
            onClick={() => setSubTab('skills')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'skills'
                ? 'bg-[#353533] text-[#ececec]'
                : 'text-[#9b9b99] hover:text-[#ececec]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Skills ({skills.filter((s) => s.enabled).length})
          </button>
        </div>
      </div>

      {/* MCP SERVERS PANEL */}
      {subTab === 'mcp' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 lg:overflow-hidden">
          <form
            onSubmit={handleAddServer}
            className="lg:col-span-5 workspace-card p-4 space-y-3 h-fit"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <span className="text-sm font-medium text-[#ececec]">
                Register MCP Server
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('filesystem')}
                  className="px-2 py-0.5 rounded-md border border-white/[0.1] bg-[#1b1b1a] text-[11px] text-[#c5c5c2] hover:text-white cursor-pointer"
                >
                  + Filesystem
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('memory')}
                  className="px-2 py-0.5 rounded-md border border-white/[0.1] bg-[#1b1b1a] text-[11px] text-[#c5c5c2] hover:text-white cursor-pointer"
                >
                  + Memory
                </button>
              </div>
            </div>

            {mcpError && (
              <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-400/30 rounded-lg px-2.5 py-1.5">
                {mcpError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Server name"
                className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
              />
              <select
                value={transport}
                onChange={(e) => setTransport(e.target.value)}
                className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] focus:outline-none"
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
                  className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] font-mono placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
                />
                <input
                  type="text"
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  placeholder="Arguments (space-separated)"
                  className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] font-mono placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
                />
                <textarea
                  rows={2}
                  value={envJson}
                  onChange={(e) => setEnvJson(e.target.value)}
                  placeholder='Env JSON, e.g. {"API_KEY":"..."}'
                  className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] font-mono placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
                />
              </>
            ) : (
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="MCP Endpoint URL (https://...)"
                className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] font-mono placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
              />
            )}

            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-[#d97757] hover:bg-[#e28567] text-white font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add & Connect Server
            </button>
          </form>

          {/* Server List */}
          <div className="lg:col-span-7 workspace-card p-4 flex flex-col gap-3 overflow-y-auto workspace-scroll max-h-[540px]">
            <h3 className="text-sm font-medium text-[#ececec] border-b border-white/[0.08] pb-2.5">
              Configured MCP Servers
            </h3>

            {servers.length === 0 ? (
              <div className="text-center py-10 text-xs text-[#8e8e8b]">
                No MCP servers registered yet. Add one on the left or click a preset.
              </div>
            ) : (
              servers.map((srv) => {
                const isConn = srv.status === 'connected';
                const expanded = expandedServerId === srv.id;
                return (
                  <div
                    key={srv.id}
                    className="rounded-xl border border-white/[0.08] bg-[#222220] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isConn
                                ? 'bg-emerald-400'
                                : srv.status === 'error'
                                ? 'bg-rose-400'
                                : 'bg-[#6f6f6d]'
                            }`}
                          />
                          <span className="text-sm font-medium text-[#ececec]">{srv.name}</span>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#1b1b1a] border border-white/[0.06] text-[#b4b4b2]">
                            {srv.transport} · {srv.tools?.length || 0} tools
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#8e8e8b] mt-1 truncate max-w-md">
                          {srv.transport === 'http'
                            ? srv.url
                            : `${srv.command} ${(srv.args || []).join(' ')}`}
                        </div>
                        {srv.lastError && (
                          <div className="text-[11px] text-rose-300 mt-1">{srv.lastError}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => toggleConnect(srv)}
                          disabled={busyServerId === srv.id}
                          className="px-2.5 py-1 rounded-lg bg-[#353533] hover:bg-[#40403e] text-xs text-[#ececec] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Power className="w-3 h-3 text-[#d97757]" />
                          {busyServerId === srv.id
                            ? 'Working'
                            : isConn
                            ? 'Disconnect'
                            : 'Connect'}
                        </button>
                        {srv.tools?.length > 0 && (
                          <button
                            onClick={() => setExpandedServerId(expanded ? null : srv.id)}
                            className="p-1.5 rounded-lg border border-white/[0.08] text-[#b4b4b2] hover:text-white cursor-pointer"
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
                          className="p-1.5 text-[#8e8e8b] hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {expanded && srv.tools?.length > 0 && (
                      <div className="pt-2 border-t border-white/[0.06] space-y-2">
                        {srv.tools.map((t) => {
                          const key = `${srv.id}:${t.name}`;
                          const st = testToolState[key] || { argsJson: '{}', output: '' };
                          return (
                            <div
                              key={t.name}
                              className="rounded-lg bg-[#161615] border border-white/[0.08] p-2.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono text-xs text-[#ececec]">
                                  {t.name}
                                </span>
                                <button
                                  onClick={() => handleTestTool(srv.id, t.name)}
                                  className="px-2.5 py-0.5 rounded-md bg-[#d97757] hover:bg-[#e28567] text-[11px] text-white flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-2.5 h-2.5" />
                                  Run
                                </button>
                              </div>
                              {t.description && (
                                <p className="text-[11px] text-[#9b9b99]">{t.description}</p>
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
                                className="w-full bg-[#1f1f1e] border border-white/[0.08] rounded px-2 py-1 text-[11px] font-mono text-[#ececec]"
                              />
                              {st.output && (
                                <pre className="text-[11px] font-mono text-emerald-200 bg-[#121211] p-2 rounded max-h-32 overflow-auto whitespace-pre-wrap">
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
          <aside className="lg:col-span-5 workspace-card p-3.5 flex flex-col gap-2.5 overflow-hidden">
            <div className="flex gap-1 bg-[#1b1b1a] p-0.5 rounded-lg border border-white/[0.06]">
              {[
                { id: 'all', label: 'All' },
                { id: 'workspace', label: 'JARVIS' },
                { id: 'local', label: 'Local System' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setSkillFilter(f.id)}
                  className={`flex-1 py-1 rounded-md text-xs cursor-pointer transition-colors ${
                    skillFilter === f.id
                      ? 'bg-[#353533] text-[#ececec] font-medium'
                      : 'text-[#9b9b99] hover:text-[#ececec]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8e8e8b] absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={skillQuery}
                onChange={(e) => setSkillQuery(e.target.value)}
                placeholder="Search skills..."
                className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#ececec] placeholder-[#7c7c7a] focus:outline-none focus:border-[#d97757]"
              />
            </div>

            <form onSubmit={handleCreateSkill} className="flex gap-1.5">
              <input
                type="text"
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="New skill slug (e.g. meeting-notes)"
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

            <div className="flex-1 overflow-y-auto workspace-scroll space-y-1.5 pr-1 max-h-[380px]">
              {filteredSkills.map((s) => {
                const selected = s.id === selectedSkillId;
                return (
                  <div
                    key={s.id}
                    onClick={() => selectSkill(s)}
                    className={`rounded-xl border p-2.5 transition-all cursor-pointer ${
                      selected
                        ? 'border-[#d97757]/55 bg-[#353533]'
                        : 'border-white/[0.07] bg-[#222220] hover:bg-[#2a2a28]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="truncate">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-[#ececec] truncate">
                            {s.name}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#1b1b1a] text-[#9b9b99]">
                            {s.source}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#d97757]/90">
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
                          className={`p-1 rounded-md border cursor-pointer ${
                            s.pinned
                              ? 'border-amber-400/50 text-amber-300 bg-amber-500/15'
                              : 'border-white/[0.08] text-[#8e8e8b]'
                          }`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => handleToggleSkillState(s, { enabled: !s.enabled })}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer ${
                            s.enabled
                              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-white/[0.08] text-[#8e8e8b]'
                          }`}
                        >
                          {s.enabled ? 'On' : 'Off'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Skill Viewer / Editor */}
          <div className="lg:col-span-7 workspace-card p-4 flex flex-col gap-2.5 overflow-hidden">
            {!activeSkillObj ? (
              <div className="flex-1 flex items-center justify-center text-xs text-[#8e8e8b]">
                Select a skill to inspect or edit.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                  <div>
                    <span className="font-mono text-xs text-[#d4d4d2]">
                      /{activeSkillObj.slug} · {activeSkillObj.source.toUpperCase()}
                    </span>
                    {skillMsg && (
                      <span className="ml-3 text-xs text-emerald-300">
                        {skillMsg}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {activeSkillObj.source === 'workspace' && (
                      <>
                        <button
                          onClick={handleSaveSkill}
                          className="px-3 py-1 rounded-lg bg-[#d97757] hover:bg-[#e28567] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          Save
                        </button>
                        <button
                          onClick={() => handleDeleteSkill(activeSkillObj)}
                          className="p-1.5 rounded-lg border border-rose-400/30 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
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
                    className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec]"
                  />
                  <input
                    type="text"
                    value={editDesc}
                    readOnly={activeSkillObj.source !== 'workspace'}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Description / trigger keywords"
                    className="bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec]"
                  />
                </div>

                <textarea
                  value={editBody}
                  readOnly={activeSkillObj.source !== 'workspace'}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="flex-1 min-h-[260px] w-full bg-[#181817] border border-white/[0.08] rounded-lg p-3.5 text-xs font-mono text-[#e5e5e3] leading-relaxed focus:outline-none focus:border-[#d97757] resize-none workspace-scroll"
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
