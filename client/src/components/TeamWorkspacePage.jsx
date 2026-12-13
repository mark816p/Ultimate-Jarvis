import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  Filter,
  Plus,
  Mic,
  MicOff,
  Volume2,
  ArrowUp,
  FolderGit2,
  Settings2,
  Trash2,
  Terminal,
  FileCode2,
  Sparkles,
  Share2,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  X,
  FolderOpen,
  ListChecks,
  ShieldAlert,
  Store,
  Minimize2,
} from 'lucide-react';
import { EmployeeAvatar, ChannelClusterAvatar } from './EmployeeAvatar';
import {
  QueueDrawer,
  ApprovalInboxDrawer,
  WorkspaceFilesDrawer,
  MarketplaceModal,
} from './OpenBotPanels';

const AVATAR_SHAPES = ['pill', 'cloud', 'scallop', 'diamond', 'triangle', 'pentagon', 'hexagon'];
const AVATAR_COLORS = [
  '#22b8cf',
  '#9ca3af',
  '#65d622',
  '#ef4444',
  '#3b82f6',
  '#8b5cf6',
  '#d97757',
  '#f59e0b',
];

const STARTER_PROMPTS = {
  general: [
    '@Manager Plan a quick codebase quality & UI audit using Designer and Janitor.',
    '@Sr. Software Developer Inspect server/codingEngine.js and summarize our coding tools.',
    '@Designer Review our warm-dark workspace tokens and suggest 3 micro-polish ideas.',
  ],
  'sr-dev': [
    'Inspect package.json and server/ using code_glob and code_read, then summarize architecture.',
    'Run git status and git log via code_git and report recent release milestones.',
    'Audit server/llmService.js for edge cases and verify build cleanliness.',
  ],
  'jr-dev': [
    'Use code_glob to list all React components in client/src/components and summarize each.',
    'Search for all SSE event names across client/ and server/ using code_grep.',
  ],
  designer: [
    'Read client/src/index.css and audit our warm-dark color tokens, typography, and spacing.',
    'Create a reusable UI Finish Gate checklist skill and send takeaways to Knowledge Manager.',
  ],
  'knowledge-manager': [
    'Summarize our current Obsidian Memory Vault notes and active workspace skills.',
    'Read README or package.json and index an updated architecture note into Knowledge/.',
  ],
  janitor: [
    'Scan client/src and server/ with code_grep for any console.warn or unused helper patterns.',
    'Check git status and verify there are no stray temporary files in the workspace.',
  ],
  manager: [
    'Delegate a codebase structure check to Sr. Software Developer and give me an executive brief.',
    'Coordinate Designer and Knowledge Manager to document our current UI design system.',
  ],
};

function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function renderInlineMarkdown(text) {
  const tokens = String(text || '').split(
    /(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/g
  );
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-[#2c2c2a] border border-white/10 font-mono text-[12px] text-[#f0a58d]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (/^https?:\/\//.test(tok)) {
      return (
        <a
          key={i}
          href={tok}
          target="_blank"
          rel="noreferrer"
          className="text-[#63b3ed] hover:underline break-all"
        >
          {tok}
        </a>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);
  const onCopy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="my-2.5 rounded-xl border border-white/10 bg-[#141413] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#1c1c1b] border-b border-white/[0.06] text-[11px] font-mono text-[#9b9b99]">
        <span>{lang || 'code'}</span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1 text-[#b4b4b2] hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[12.5px] font-mono text-[#e6e6e4] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function RichMessageBody({ content }) {
  const blocks = String(content || '').split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-2 text-[14px] leading-[1.62] text-[#e4e4e2]">
      {blocks.map((block, bi) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3);
          const nl = inner.indexOf('\n');
          const lang = nl > -1 ? inner.slice(0, nl).trim() : '';
          const code = nl > -1 ? inner.slice(nl + 1) : inner;
          return <CodeBlock key={bi} lang={lang} code={code} />;
        }

        const lines = block.split('\n');
        return (
          <div key={bi} className="space-y-1.5">
            {lines.map((line, li) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={li} className="h-1" />;
              if (/^###\s+/.test(trimmed)) {
                return (
                  <h4 key={li} className="text-[14px] font-semibold text-white pt-1">
                    {renderInlineMarkdown(trimmed.replace(/^###\s+/, ''))}
                  </h4>
                );
              }
              if (/^##\s+/.test(trimmed)) {
                return (
                  <h3 key={li} className="text-[15px] font-semibold text-white pt-1.5">
                    {renderInlineMarkdown(trimmed.replace(/^##\s+/, ''))}
                  </h3>
                );
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span className="text-[#9b9b99] mt-[2px]">•</span>
                    <span>{renderInlineMarkdown(trimmed.replace(/^[-*•]\s+/, ''))}</span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const m = trimmed.match(/^(\d+\.)\s+(.*)$/);
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span className="font-mono text-[12.5px] text-[#b4b4b2] mt-[1px] shrink-0">
                      {m[1]}
                    </span>
                    <span>{renderInlineMarkdown(m[2])}</span>
                  </div>
                );
              }
              return <p key={li}>{renderInlineMarkdown(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

function ToolCallsStrip({ toolCalls = [] }) {
  const [expanded, setExpanded] = useState(false);
  if (!Array.isArray(toolCalls) || toolCalls.length === 0) return null;

  return (
    <div className="mb-2.5 rounded-lg border border-white/[0.08] bg-[#161615] px-2.5 py-1.5">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left text-[11.5px] text-[#b4b4b2] hover:text-white cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 font-mono">
          <Terminal className="w-3.5 h-3.5 text-[#d97757]" />
          <span>
            {toolCalls.length} agentic tool {toolCalls.length === 1 ? 'step' : 'steps'} (
            {toolCalls
              .slice(0, 4)
              .map((t) => t.name)
              .join(', ')}
            {toolCalls.length > 4 ? '…' : ''})
          </span>
        </span>
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>

      {expanded && (
        <div className="mt-2 pt-2 border-t border-white/[0.06] space-y-1.5 max-h-48 overflow-y-auto workspace-scroll">
          {toolCalls.map((tc, i) => (
            <div
              key={i}
              className="rounded bg-[#1f1f1e] px-2.5 py-1.5 text-[11px] font-mono flex flex-col gap-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#f0a58d] font-medium">
                  {tc.server ? `${tc.server} · ` : ''}
                  {tc.name}
                </span>
                <span className={tc.ok ? 'text-emerald-400' : 'text-rose-400'}>
                  {tc.ok ? 'OK' : 'ERR'}
                </span>
              </div>
              {tc.preview && (
                <div className="text-[#9b9b99] break-all line-clamp-2">{tc.preview}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TeamWorkspacePage({
  team,
  onRefreshTeam,
  models = { gemini: [], opencode: [] },
  teamQueue = { paused: false, items: [] },
  onRefreshQueue,
  approvals = { mode: 'safe', pending: [], history: [] },
  onRefreshApprovals,
  voiceState,
  onToggleMic,
  onSpeakText,
  settings,
}) {
  const employees = team?.employees || [];
  const channels = team?.channels || [];

  const [selected, setSelected] = useState({ type: 'employee', id: 'designer' });
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'channels' | 'agents'
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [liveStreamMsg, setLiveStreamMsg] = useState(null);
  const [modalMode, setModalMode] = useState(null); // 'hire' | 'edit' | 'channel' | null
  const [activeDrawer, setActiveDrawer] = useState(null); // 'queue' | 'approvals' | 'files' | 'marketplace' | null

  // Modal form state
  const [formName, setFormName] = useState('');
  const [formRole, setFormRole] = useState('');
  const [formShape, setFormShape] = useState('pill');
  const [formColor, setFormColor] = useState('#22b8cf');
  const [formCwd, setFormCwd] = useState('');
  const [formPinned, setFormPinned] = useState(true);
  const [formInstructions, setFormInstructions] = useState('');
  const [formError, setFormError] = useState('');

  const feedEndRef = useRef(null);

  const activeChannel =
    selected.type === 'channel'
      ? channels.find((c) => c.id === selected.id) || channels[0]
      : null;
  const activeEmployee =
    selected.type === 'employee'
      ? employees.find((e) => e.id === selected.id) || employees[0]
      : null;

  useEffect(() => {
    if (selected.type === 'employee' && !activeEmployee && employees.length > 0) {
      setSelected({ type: 'employee', id: employees[0].id });
    } else if (selected.type === 'channel' && !activeChannel && channels.length > 0) {
      setSelected({ type: 'channel', id: channels[0].id });
    }
  }, [selected, activeEmployee, activeChannel, employees, channels]);

  const currentMessages = useMemo(() => {
    const base =
      selected.type === 'channel'
        ? activeChannel?.messages || []
        : activeEmployee?.messages || [];
    if (
      liveStreamMsg &&
      liveStreamMsg.targetType === selected.type &&
      liveStreamMsg.targetId === selected.id
    ) {
      return [...base, liveStreamMsg.userMsg, liveStreamMsg.assistantMsg];
    }
    return base;
  }, [selected, activeChannel, activeEmployee, liveStreamMsg]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages.length, liveStreamMsg?.assistantMsg?.content]);

  const filteredChannels = useMemo(() => {
    if (filterMode === 'agents') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q) ||
        (c.lastPreview || '').toLowerCase().includes(q)
    );
  }, [channels, searchQuery, filterMode]);

  const filteredEmployees = useMemo(() => {
    if (filterMode === 'channels') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q) ||
        (e.lastPreview || '').toLowerCase().includes(q)
    );
  }, [employees, searchQuery, filterMode]);

  const dockEmployees = useMemo(() => {
    const pinned = employees.filter((e) => e.pinnedInDock);
    return pinned.length > 0 ? pinned : employees.slice(0, 4);
  }, [employees]);

  const openHireModal = () => {
    setFormName('');
    setFormRole('Full-Stack Specialist');
    setFormShape('hexagon');
    setFormColor('#d97757');
    setFormCwd(employees[0]?.cwd || '');
    setFormPinned(true);
    setFormInstructions('');
    setFormError('');
    setModalMode('hire');
  };

  const openEditModal = () => {
    if (!activeEmployee) return;
    setFormName(activeEmployee.name);
    setFormRole(activeEmployee.role);
    setFormShape(activeEmployee.avatarShape || 'pill');
    setFormColor(activeEmployee.color || '#22b8cf');
    setFormCwd(activeEmployee.cwd || '');
    setFormPinned(Boolean(activeEmployee.pinnedInDock));
    setFormInstructions(activeEmployee.instructions || '');
    setFormError('');
    setModalMode('edit');
  };

  const openNewChannelModal = () => {
    setFormName('');
    setFormRole('Cross-functional project room');
    setFormError('');
    setModalMode('channel');
  };

  const handleModalSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      if (modalMode === 'hire') {
        const res = await fetch('/api/team/employees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formName,
            role: formRole,
            avatarShape: formShape,
            color: formColor,
            cwd: formCwd,
            pinnedInDock: formPinned,
            instructions: formInstructions,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed creating employee');
        await onRefreshTeam();
        if (data.employee?.id) {
          setSelected({ type: 'employee', id: data.employee.id });
        }
      } else if (modalMode === 'edit' && activeEmployee) {
        const res = await fetch(`/api/team/employees/${encodeURIComponent(activeEmployee.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formName,
            role: formRole,
            avatarShape: formShape,
            color: formColor,
            cwd: formCwd,
            pinnedInDock: formPinned,
            instructions: formInstructions,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed updating employee');
        await onRefreshTeam();
      } else if (modalMode === 'channel') {
        const res = await fetch('/api/team/channels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formName,
            subtitle: formRole,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed creating channel');
        await onRefreshTeam();
        if (data.channel?.id) {
          setSelected({ type: 'channel', id: data.channel.id });
        }
      }
      setModalMode(null);
    } catch (err) {
      setFormError(err.message);
    }
  };

  const handleDeleteCurrentEmployee = async () => {
    if (!activeEmployee || activeEmployee.builtIn) return;
    const res = await fetch(`/api/team/employees/${encodeURIComponent(activeEmployee.id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setModalMode(null);
      await onRefreshTeam();
      setSelected({ type: 'employee', id: 'designer' });
    }
  };

  const handleClearCurrentThread = async () => {
    const targetId = selected.type === 'channel' ? activeChannel?.id : activeEmployee?.id;
    if (!targetId) return;
    await fetch('/api/team/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetType: selected.type, targetId }),
    });
    await onRefreshTeam();
  };

  const sendMessage = async (rawText) => {
    const text = String(rawText ?? input).trim();
    if (!text || sending) return;
    const targetType = selected.type;
    const targetId = targetType === 'channel' ? activeChannel?.id : activeEmployee?.id;
    if (!targetId) return;

    setInput('');
    setSending(true);

    const nowIso = new Date().toISOString();
    const initialAuthor =
      targetType === 'employee'
        ? {
            authorName: activeEmployee?.name || 'Agent',
            authorShape: activeEmployee?.avatarShape || 'pill',
            authorColor: activeEmployee?.color || '#22b8cf',
          }
        : {
            authorName: 'Team Lead',
            authorShape: 'pentagon',
            authorColor: '#8b5cf6',
          };

    setLiveStreamMsg({
      targetType,
      targetId,
      userMsg: {
        id: `live-u-${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: nowIso,
      },
      assistantMsg: {
        id: `live-a-${Date.now()}`,
        role: 'assistant',
        ...initialAuthor,
        content: '',
        streaming: true,
        toolCalls: [],
        filesWritten: [],
        skillsCreated: [],
        handoffs: [],
        timestamp: nowIso,
      },
    });

    try {
      const res = await fetch('/api/team/message/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, targetId, message: text }),
      });

      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      let donePayload = null;

      const handleBlock = (block) => {
        const lines = block.split(/\r?\n/);
        let ev = 'message';
        const dataLines = [];
        for (const l of lines) {
          if (l.startsWith('event:')) ev = l.slice(6).trim();
          else if (l.startsWith('data:')) dataLines.push(l.slice(5).trim());
        }
        if (!dataLines.length) return;
        const payload = JSON.parse(dataLines.join('\n'));

        if (ev === 'agent_start') {
          setLiveStreamMsg((prev) =>
            prev
              ? {
                  ...prev,
                  assistantMsg: {
                    ...prev.assistantMsg,
                    authorName: payload.name,
                    authorShape: payload.avatarShape,
                    authorColor: payload.color,
                  },
                }
              : prev
          );
        } else if (ev === 'delta' && payload.text) {
          setLiveStreamMsg((prev) =>
            prev
              ? {
                  ...prev,
                  assistantMsg: {
                    ...prev.assistantMsg,
                    content: `${prev.assistantMsg.content}${payload.text}`,
                  },
                }
              : prev
          );
        } else if (ev === 'tool_call') {
          setLiveStreamMsg((prev) =>
            prev
              ? {
                  ...prev,
                  assistantMsg: {
                    ...prev.assistantMsg,
                    toolCalls: [...(prev.assistantMsg.toolCalls || []), payload],
                  },
                }
              : prev
          );
        } else if (ev === 'done') {
          donePayload = payload;
        } else if (ev === 'error') {
          throw new Error(payload.error || 'Agent execution failed');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let sep;
        while ((sep = buf.indexOf('\n\n')) !== -1) {
          const b = buf.slice(0, sep);
          buf = buf.slice(sep + 2);
          if (b.trim()) handleBlock(b);
        }
      }
      if (buf.trim()) handleBlock(buf);

      await onRefreshTeam();
      setLiveStreamMsg(null);

      if (settings?.voiceAutoSpeak && donePayload?.reply && onSpeakText) {
        onSpeakText(donePayload.reply);
      }
    } catch (err) {
      setLiveStreamMsg((prev) =>
        prev
          ? {
              ...prev,
              assistantMsg: {
                ...prev.assistantMsg,
                content: `Error: ${err.message}`,
                streaming: false,
              },
            }
          : null
      );
      setTimeout(() => setLiveStreamMsg(null), 4000);
    } finally {
      setSending(false);
    }
  };

  const activeTitle =
    selected.type === 'channel' ? activeChannel?.name || 'General' : activeEmployee?.name || 'Agent';
  const activeSubtitle =
    selected.type === 'channel' ? activeChannel?.subtitle : activeEmployee?.role;
  const starterList =
    selected.type === 'channel'
      ? STARTER_PROMPTS.general
      : STARTER_PROMPTS[activeEmployee?.id] || [
          `Inspect the workspace with code_glob and summarize how you can help as ${activeTitle}.`,
        ];

  return (
    <div className="relative flex-1 flex min-h-0 overflow-hidden bg-[#212121] text-[#ececec]">
      {/* Left OpenBot Roster Sidebar */}
      <aside className="w-[255px] sm:w-[276px] shrink-0 bg-[#171717] border-r border-white/[0.08] flex flex-col min-h-0 select-none">
        {/* Top Search + Filter + Add Bar */}
        <div className="p-3 pb-2 flex items-center gap-1.5">
          <div className="flex-1 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#232322] border border-white/[0.07] focus-within:border-white/20 transition-colors">
            <Search className="w-3.5 h-3.5 text-[#8e8e8b] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search channels and employees"
              className="w-full bg-transparent text-[12.5px] text-[#ececec] placeholder-[#7c7c7a] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              setFilterMode((m) => (m === 'all' ? 'agents' : m === 'agents' ? 'channels' : 'all'))
            }
            title={`Filter: ${filterMode}`}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              filterMode !== 'all'
                ? 'bg-[#2f2f2d] text-[#f0a58d]'
                : 'text-[#8e8e8b] hover:text-white hover:bg-[#232322]'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer('marketplace')}
            title="OpenBot Marketplace (Agents & Skills)"
            className="p-1.5 rounded-lg text-[#d97757] hover:text-white hover:bg-[#232322] transition-colors cursor-pointer"
          >
            <Store className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={openHireModal}
            title="Hire Employee Agent"
            className="p-1.5 rounded-lg text-[#8e8e8b] hover:text-white hover:bg-[#232322] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Roster Items (Channels + Employees) */}
        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5 workspace-scroll">
          {filteredChannels.map((ch) => {
            const isSelected = selected.type === 'channel' && selected.id === ch.id;
            return (
              <button
                key={`ch-${ch.id}`}
                type="button"
                onClick={() => setSelected({ type: 'channel', id: ch.id })}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#272726]' : 'hover:bg-[#1f1f1e]'
                }`}
              >
                <ChannelClusterAvatar
                  employees={employees}
                  memberIds={ch.memberIds}
                  size={36}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[13.5px] font-semibold text-[#f3f3f2] truncate">
                        {ch.name}
                      </span>
                      {ch.subtitle && (
                        <span className="px-1.5 py-0.5 rounded bg-[#2d2d2b] text-[10px] text-[#9b9b99] truncate max-w-[74px]">
                          {ch.subtitle}
                        </span>
                      )}
                    </div>
                    <span className="text-[10.5px] text-[#7c7c7a] shrink-0">
                      {formatShortDate(ch.updatedAt)}
                    </span>
                  </div>
                  <div className="text-[12px] text-[#8e8e8b] truncate mt-0.5">
                    {ch.lastPreview || ch.subtitle}
                  </div>
                </div>
              </button>
            );
          })}

          {filteredEmployees.map((emp) => {
            const isSelected = selected.type === 'employee' && selected.id === emp.id;
            return (
              <button
                key={`emp-${emp.id}`}
                type="button"
                onClick={() => setSelected({ type: 'employee', id: emp.id })}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#272726]' : 'hover:bg-[#1f1f1e]'
                }`}
              >
                <EmployeeAvatar
                  shape={emp.avatarShape}
                  color={emp.color}
                  size={36}
                  working={emp.status === 'working'}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[13.5px] font-semibold text-[#f3f3f2] truncate">
                      {emp.name}
                    </span>
                    <span className="text-[10.5px] text-[#7c7c7a] shrink-0">
                      {formatShortDate(emp.updatedAt)}
                    </span>
                  </div>
                  <div className="text-[12px] text-[#8e8e8b] truncate mt-0.5">
                    {emp.status === 'working' ? (
                      <span className="text-emerald-400">Working on task…</span>
                    ) : (
                      emp.lastPreview || emp.role
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom Left Quick Actions Footer */}
        <div className="p-2.5 border-t border-white/[0.07] flex items-center justify-between gap-2 bg-[#151514]">
          <button
            type="button"
            onClick={openHireModal}
            className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#262625] hover:bg-[#2f2f2d] border border-white/[0.08] text-[12px] font-medium text-[#ececec] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-[#d97757]" />
            Hire Agent
          </button>
          <button
            type="button"
            onClick={openNewChannelModal}
            className="py-1.5 px-2.5 rounded-lg bg-[#1e1e1d] hover:bg-[#282827] border border-white/[0.07] text-[12px] text-[#b4b4b2] hover:text-white cursor-pointer transition-colors"
          >
            # Channel
          </button>
        </div>
      </aside>

      {/* Center Conversation & Coding Feed */}
      <section className="flex-1 flex flex-col min-w-0 min-h-0 xl:pr-14">
        {/* Active Employee / Channel Header */}
        <div className="px-5 py-2.5 border-b border-white/[0.07] bg-[#1d1d1c]/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {selected.type === 'channel' ? (
              <ChannelClusterAvatar
                employees={employees}
                memberIds={activeChannel?.memberIds || []}
                size={32}
              />
            ) : (
              <EmployeeAvatar
                shape={activeEmployee?.avatarShape}
                color={activeEmployee?.color}
                size={32}
                working={activeEmployee?.status === 'working'}
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[14.5px] font-semibold text-white truncate">{activeTitle}</h2>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] bg-[#2a2a28] border border-white/[0.08] text-[#b4b4b2] hidden sm:inline">
                  Claude Code Engine
                </span>
              </div>
              <p className="text-[11.5px] text-[#8e8e8b] truncate">{activeSubtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {selected.type === 'employee' && activeEmployee && (
              <select
                aria-label="Hot-swap agent model"
                value={
                  activeEmployee.preferredProvider && activeEmployee.preferredModel
                    ? `${activeEmployee.preferredProvider}::${activeEmployee.preferredModel}`
                    : ''
                }
                onChange={async (e) => {
                  const val = e.target.value;
                  const [prov, mod] = val ? val.split('::') : [null, null];
                  await fetch(`/api/team/employees/${encodeURIComponent(activeEmployee.id)}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      preferredProvider: prov || null,
                      preferredModel: mod || null,
                    }),
                  });
                  await onRefreshTeam?.();
                }}
                className="px-2 py-1 rounded-lg bg-[#262625] border border-white/[0.08] text-[11px] font-mono text-[#c8c8c6] max-w-[175px] outline-none cursor-pointer"
              >
                <option value="">Engine: Auto Default</option>
                {(models?.gemini || []).map((m) => (
                  <option key={`g-${m.id}`} value={`gemini::${m.id}`}>
                    Gemini · {m.name || m.id}
                  </option>
                ))}
                {(models?.opencode || []).map((m) => (
                  <option key={`o-${m.id}`} value={`opencode::${m.id}`}>
                    OpenCode · {m.name || m.id}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={compacting}
              onClick={async () => {
                const targetId = selected.type === 'channel' ? activeChannel?.id : activeEmployee?.id;
                if (!targetId) return;
                setCompacting(true);
                try {
                  await fetch('/api/team/compact', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ targetType: selected.type, targetId }),
                  });
                  await onRefreshTeam?.();
                } finally {
                  setCompacting(false);
                }
              }}
              title="Compact earlier conversation turns into memory"
              className="px-2 py-1 rounded-lg bg-[#262625] hover:bg-[#2f2f2d] border border-white/[0.08] text-[11px] text-[#c8c8c6] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Minimize2 className="w-3 h-3 text-[#d97757]" />
              {compacting ? '...' : 'Compact'}
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer('files')}
              title="Dedicated Workspace & Shared Folder"
              className="px-2 py-1 rounded-lg bg-[#262625] hover:bg-[#2f2f2d] border border-white/[0.08] text-[11px] text-[#c8c8c6] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#d97757]" />
              Files
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer('queue')}
              title="FIFO Task Queue"
              className="px-2 py-1 rounded-lg bg-[#262625] hover:bg-[#2f2f2d] border border-white/[0.08] text-[11px] text-[#c8c8c6] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <ListChecks className="w-3.5 h-3.5 text-sky-400" />
              Queue
              {(teamQueue?.items || []).filter((i) =>
                ['queued', 'running', 'interrupted'].includes(i.status)
              ).length > 0 && (
                <span className="px-1.5 rounded-full bg-sky-500/25 text-sky-300 font-mono text-[10px]">
                  {(teamQueue?.items || []).filter((i) =>
                    ['queued', 'running', 'interrupted'].includes(i.status)
                  ).length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer('approvals')}
              title="Approval Inbox"
              className={`px-2 py-1 rounded-lg border text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                (approvals?.pending?.length || 0) > 0
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 animate-pulse'
                  : 'bg-[#262625] hover:bg-[#2f2f2d] border-white/[0.08] text-[#c8c8c6] hover:text-white'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              Inbox
              {(approvals?.pending?.length || 0) > 0 && (
                <span className="px-1 rounded-full bg-amber-400/30 font-mono text-[10px]">
                  {approvals.pending.length}
                </span>
              )}
            </button>

            {selected.type === 'employee' && activeEmployee && (
              <button
                type="button"
                onClick={openEditModal}
                title="Configure Employee"
                className="p-1.5 rounded-lg bg-[#262625] hover:bg-[#2f2f2d] border border-white/[0.08] text-[#b4b4b2] hover:text-white cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClearCurrentThread}
              title="Clear conversation"
              className="p-1.5 rounded-lg bg-[#262625] hover:bg-[#2f2f2d] border border-white/[0.08] text-[#8e8e8b] hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-5 space-y-4 workspace-scroll">
          <div className="max-w-3xl mx-auto space-y-4">
            {currentMessages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl bg-[#2f2f2d] border border-white/[0.09] px-4 py-2.5 text-[14px] text-[#f3f3f2] leading-relaxed">
                      {msg.senderName && (
                        <div className="text-[11px] font-medium text-[#d97757] mb-1">
                          Delegated by {msg.senderName}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className="rounded-2xl bg-[#1a1a19] border border-white/[0.07] p-4 sm:p-5 shadow-sm"
                >
                  {/* Author Header */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5">
                      <EmployeeAvatar
                        shape={msg.authorShape || activeEmployee?.avatarShape || 'pill'}
                        color={msg.authorColor || activeEmployee?.color || '#22b8cf'}
                        size={26}
                        working={Boolean(msg.streaming)}
                      />
                      <span className="text-[13px] font-semibold text-white">
                        {msg.authorName || activeTitle}
                      </span>
                      {msg.model && (
                        <span className="text-[11px] font-mono text-[#7c7c7a]">
                          {msg.model}
                          {msg.latencyMs ? ` · ${msg.latencyMs}ms` : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {onSpeakText && msg.content && !msg.streaming && (
                        <button
                          type="button"
                          onClick={() => onSpeakText(msg.content)}
                          title="Read aloud"
                          className="text-[#7c7c7a] hover:text-[#ececec] cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <span className="text-[11px] text-[#7c7c7a]">
                        {formatShortDate(msg.timestamp)}
                      </span>
                    </div>
                  </div>

                  {/* Live / Completed Tool Steps */}
                  <ToolCallsStrip toolCalls={msg.toolCalls} />

                  {/* Main Markdown Prose */}
                  {msg.content ? (
                    <RichMessageBody content={msg.content} />
                  ) : msg.streaming ? (
                    <div className="text-[13px] text-[#9b9b99] animate-pulse">
                      {msg.toolCalls?.length > 0
                        ? `Running ${msg.toolCalls[msg.toolCalls.length - 1].name}…`
                        : 'Thinking & inspecting workspace…'}
                    </div>
                  ) : null}

                  {/* OpenBot Artifact Footer Callouts (Skills Created, Memory/Channel Handoffs, Files Written) */}
                  {(msg.skillsCreated?.length > 0 ||
                    msg.handoffs?.length > 0 ||
                    msg.filesWritten?.length > 0) && (
                    <div className="mt-4 pt-3 border-t border-white/[0.07] space-y-1.5 text-[12.5px]">
                      {msg.skillsCreated?.map((sk, idx) => (
                        <div key={idx} className="text-[#d4d4d2]">
                          <strong className="text-white inline-flex items-center gap-1 mr-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[#d97757]" />
                            Skill created:
                          </strong>
                          <span>"{sk.name}" </span>
                          <code className="px-1.5 py-0.5 rounded bg-[#262625] font-mono text-[11.5px] text-[#f0a58d]">
                            {sk.id || sk.slug}
                          </code>
                          <span className="text-[#9b9b99]"> — installed in workspace skills.</span>
                        </div>
                      ))}

                      {msg.handoffs?.length > 0 && (
                        <div className="text-[#d4d4d2]">
                          <strong className="text-white inline-flex items-center gap-1 mr-1.5">
                            <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                            Memory/channel:
                          </strong>
                          <span>
                            {msg.handoffs
                              .map((h) => `${h.target} (${h.summary})`)
                              .join(' · ')}
                          </span>
                        </div>
                      )}

                      {msg.filesWritten?.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[#d4d4d2]">
                          <strong className="text-white inline-flex items-center gap-1">
                            <FileCode2 className="w-3.5 h-3.5 text-[#63b3ed]" />
                            Files written:
                          </strong>
                          {msg.filesWritten.map((fp, idx) => (
                            <code
                              key={idx}
                              className="px-2 py-0.5 rounded bg-[#252524] border border-white/10 font-mono text-[11.5px] text-[#93c5fd]"
                            >
                              {fp}
                            </code>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Quick Role Prompts */}
            {currentMessages.length <= 1 && !sending && (
              <div className="pt-2 flex flex-wrap gap-2">
                {starterList.map((promptText, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendMessage(promptText)}
                    className="text-left px-3 py-2 rounded-xl bg-[#262625] hover:bg-[#2e2e2c] border border-white/[0.08] text-[12.5px] text-[#d4d4d2] hover:text-white transition-colors cursor-pointer"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            )}

            <div ref={feedEndRef} />
          </div>
        </div>

        {/* Bottom OpenBot Composer Pill */}
        <div className="px-4 sm:px-7 pb-4 pt-1">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="max-w-3xl mx-auto workspace-composer px-3 py-2 flex items-center gap-2.5"
          >
            <button
              type="button"
              onClick={() => {
                if (selected.type === 'channel') {
                  setInput((prev) => (prev ? `${prev} @` : '@Sr. Software Developer '));
                } else {
                  openEditModal();
                }
              }}
              title={
                selected.type === 'channel'
                  ? 'Mention a specialist (@)'
                  : 'Configure workspace directory & instructions'
              }
              className="w-7 h-7 rounded-full bg-[#353533] hover:bg-[#40403e] text-[#c8c8c6] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder={
                selected.type === 'channel'
                  ? `Message ${activeTitle} (@mention any teammate)…`
                  : `Message ${activeTitle}`
              }
              className="flex-1 bg-transparent text-[14px] text-[#ececec] placeholder-[#8e8e8b] focus:outline-none"
            />

            {onToggleMic && (
              <button
                type="button"
                onClick={onToggleMic}
                title="Dictate with voice"
                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                  voiceState === 'listening'
                    ? 'bg-rose-500/20 text-rose-400 animate-pulse'
                    : 'text-[#9b9b99] hover:text-white hover:bg-[#353533]'
                }`}
              >
                {voiceState === 'listening' ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              disabled={!input.trim()}
              onClick={async () => {
                const targetId = selected.type === 'channel' ? activeChannel?.id : activeEmployee?.id;
                if (!targetId || !input.trim()) return;
                await fetch('/api/team/queue', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    targetType: selected.type,
                    targetId,
                    message: input.trim(),
                  }),
                });
                setInput('');
                await onRefreshQueue?.();
              }}
              title="Add to crash-safe FIFO Queue"
              className="px-2 py-1 rounded-full bg-[#353533] hover:bg-[#444442] disabled:opacity-40 text-[11px] font-mono text-[#c8c8c6] hover:text-white cursor-pointer shrink-0"
            >
              +Queue
            </button>

            <button
              type="submit"
              disabled={!input.trim() || sending}
              title="Send message"
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                input.trim() && !sending
                  ? 'bg-[#d97757] text-white hover:bg-[#e08567]'
                  : 'bg-[#353533] text-[#7c7c7a] cursor-not-allowed'
              }`}
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </form>
        </div>
      </section>

      {/* Right Floating Employee Quick-Dock (matches OpenBot screenshot) */}
      <div
        aria-label="Pinned employees quick dock"
        className="hidden xl:flex fixed right-3 top-1/2 -translate-y-1/2 z-20 flex-col items-center gap-2.5 px-2 py-2.5 rounded-2xl bg-[#151514]/95 border border-white/[0.1] shadow-2xl backdrop-blur-md"
      >
        {dockEmployees.map((emp) => {
          const isCurrent = selected.type === 'employee' && selected.id === emp.id;
          return (
            <button
              key={`dock-${emp.id}`}
              type="button"
              onClick={() => setSelected({ type: 'employee', id: emp.id })}
              title={`${emp.name} — ${emp.role}`}
              className={`relative p-1 rounded-xl transition-all cursor-pointer ${
                isCurrent
                  ? 'bg-white/[0.12] ring-1 ring-white/25 scale-105'
                  : 'hover:bg-white/[0.06] opacity-90 hover:opacity-100'
              }`}
            >
              <EmployeeAvatar
                shape={emp.avatarShape}
                color={emp.color}
                size={32}
                working={emp.status === 'working'}
              />
            </button>
          );
        })}
        <div className="w-5 h-px bg-white/[0.1]" />
        <button
          type="button"
          onClick={openHireModal}
          title="Hire new employee agent"
          className="w-8 h-8 rounded-xl hover:bg-white/[0.08] text-[#9b9b99] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Hire / Edit Employee or Create Channel Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#1e1e1d] border border-white/[0.12] shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-white">
                {modalMode === 'hire'
                  ? 'Hire New Employee Agent'
                  : modalMode === 'edit'
                  ? `Configure ${activeEmployee?.name}`
                  : 'Create Team Channel'}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="text-[#8e8e8b] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="p-5 space-y-4">
              {modalMode !== 'channel' && (
                <div className="flex items-center gap-4 p-3 rounded-xl bg-[#161615] border border-white/[0.07]">
                  <EmployeeAvatar shape={formShape} color={formColor} size={48} />
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {AVATAR_SHAPES.map((sh) => (
                        <button
                          key={sh}
                          type="button"
                          onClick={() => setFormShape(sh)}
                          className={`px-2 py-0.5 rounded text-[11px] capitalize cursor-pointer ${
                            formShape === sh
                              ? 'bg-[#d97757] text-white'
                              : 'bg-[#282827] text-[#b4b4b2] hover:text-white'
                          }`}
                        >
                          {sh}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {AVATAR_COLORS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setFormColor(col)}
                          style={{ backgroundColor: col }}
                          className={`w-5 h-5 rounded-full cursor-pointer ${
                            formColor === col ? 'ring-2 ring-white ring-offset-1 ring-offset-[#161615]' : ''
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11.5px] text-[#9b9b99] mb-1">
                    {modalMode === 'channel' ? 'Channel Name' : 'Employee Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder={modalMode === 'channel' ? 'e.g. Frontend Guild' : 'e.g. Security Auditor'}
                    className="w-full px-3 py-2 rounded-lg bg-[#151514] border border-white/10 text-[13px] text-white focus:outline-none focus:border-[#d97757]"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] text-[#9b9b99] mb-1">
                    {modalMode === 'channel' ? 'Subtitle / Purpose' : 'Role / Title'}
                  </label>
                  <input
                    type="text"
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    placeholder="e.g. AppSec & Threat Modeling"
                    className="w-full px-3 py-2 rounded-lg bg-[#151514] border border-white/10 text-[13px] text-white focus:outline-none focus:border-[#d97757]"
                  />
                </div>
              </div>

              {modalMode !== 'channel' && (
                <>
                  <div>
                    <label className="block text-[11.5px] text-[#9b9b99] mb-1">
                      Working Directory (cwd for Claude Code-grade file & shell tools)
                    </label>
                    <input
                      type="text"
                      value={formCwd}
                      onChange={(e) => setFormCwd(e.target.value)}
                      placeholder="d:\AI Creations\Ultimate Jarvis"
                      className="w-full px-3 py-2 rounded-lg bg-[#151514] border border-white/10 text-[12.5px] font-mono text-white focus:outline-none focus:border-[#d97757]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11.5px] text-[#9b9b99] mb-1">
                      Specialist Instructions
                    </label>
                    <textarea
                      rows={4}
                      value={formInstructions}
                      onChange={(e) => setFormInstructions(e.target.value)}
                      placeholder="Describe how this employee investigates code, collaborates with teammates, and verifies results…"
                      className="w-full px-3 py-2 rounded-lg bg-[#151514] border border-white/10 text-[12.5px] text-white focus:outline-none focus:border-[#d97757]"
                    />
                  </div>

                  <label className="inline-flex items-center gap-2 text-[12.5px] text-[#c8c8c6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formPinned}
                      onChange={(e) => setFormPinned(e.target.checked)}
                      className="accent-[#d97757]"
                    />
                    Pin in right-side floating Quick-Dock
                  </label>
                </>
              )}

              {formError && (
                <div className="text-[12px] text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-between gap-2">
                {modalMode === 'edit' && activeEmployee && !activeEmployee.builtIn ? (
                  <button
                    type="button"
                    onClick={handleDeleteCurrentEmployee}
                    className="px-3 py-1.5 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 text-[12.5px] cursor-pointer"
                  >
                    Remove Agent
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalMode(null)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#2a2a28] text-[12.5px] text-[#c8c8c6] hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#d97757] hover:bg-[#e08567] text-[12.5px] font-medium text-white cursor-pointer"
                  >
                    {modalMode === 'hire'
                      ? 'Hire Agent'
                      : modalMode === 'edit'
                      ? 'Save Changes'
                      : 'Create Channel'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <QueueDrawer
        open={activeDrawer === 'queue'}
        onClose={() => setActiveDrawer(null)}
        queue={teamQueue}
        activeTarget={{
          type: selected.type,
          id: selected.type === 'channel' ? activeChannel?.id : activeEmployee?.id,
          label: activeTitle,
        }}
        onRefreshQueue={onRefreshQueue}
      />

      <ApprovalInboxDrawer
        open={activeDrawer === 'approvals'}
        onClose={() => setActiveDrawer(null)}
        approvals={approvals}
        onRefreshApprovals={onRefreshApprovals}
      />

      <WorkspaceFilesDrawer
        open={activeDrawer === 'files'}
        onClose={() => setActiveDrawer(null)}
        activeEmployeeId={activeEmployee?.id || 'manager'}
      />

      <MarketplaceModal
        open={activeDrawer === 'marketplace'}
        onClose={() => setActiveDrawer(null)}
        onRefreshTeam={onRefreshTeam}
      />
    </div>
  );
}
