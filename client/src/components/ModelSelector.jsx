import React from 'react';
import { RefreshCw, Cpu, Sparkles, Zap } from 'lucide-react';

/**
 * Universal Model Selector rendered in Chat window and synced globally with Voice UI.
 * Provides separate dropdowns for OpenCode and Gemini API.
 */
export default function ModelSelector({
  settings,
  models,
  opencodeStatus,
  onUpdateSettings,
  onRefreshModels,
  refreshing,
}) {
  const provider = settings?.provider || 'auto';
  const opencodeList = models?.opencode || [];
  const geminiList = models?.gemini || [];

  const statusColor =
    opencodeStatus?.status === 'ready'
      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
      : opencodeStatus?.status === 'probing'
      ? 'bg-amber-400 animate-pulse'
      : 'bg-rose-400';

  const statusText =
    opencodeStatus?.status === 'probing'
      ? 'PROBING...'
      : opencodeStatus?.status === 'unconfigured'
      ? 'UNCONFIGURED'
      : `${opencodeList.length} AVAILABLE`;

  const selectOpencodeModel = (modelId) => {
    onUpdateSettings({ provider: 'opencode', opencodeModel: modelId });
  };

  const selectGeminiModel = (modelId) => {
    onUpdateSettings({ provider: 'gemini', geminiModel: modelId });
  };

  return (
    <div className="hud-panel rounded-md p-3 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[10px] font-orbitron tracking-[0.2em] text-[#8ad8ee]">
          <Sparkles className="w-3.5 h-3.5 text-[#6ce5ff]" />
          <span>UNIVERSAL MODEL MATRIX (CHAT & VOICE)</span>
        </div>

        <div className="flex items-center gap-1.5">
          {['auto', 'opencode', 'gemini'].map((mode) => (
            <button
              key={mode}
              onClick={() => onUpdateSettings({ provider: mode })}
              className={`px-2.5 py-1 rounded text-[10px] font-orbitron tracking-[0.15em] uppercase transition-all cursor-pointer ${
                provider === mode
                  ? 'bg-[#5ce1ff]/20 border border-[#6ce5ff] text-[#b4f4ff] shadow-[0_0_10px_rgba(92,225,255,0.25)]'
                  : 'border border-[#5ce1ff]/20 text-[#78b6ca] hover:text-[#b4f4ff]'
              }`}
            >
              {mode === 'auto' ? 'AUTO ROUTE' : mode === 'opencode' ? 'OPENCODE' : 'GEMINI API'}
            </button>
          ))}
          <button
            onClick={onRefreshModels}
            disabled={refreshing}
            title="Refresh live models from OpenCode & Gemini API"
            className="p-1.5 rounded border border-[#5ce1ff]/25 text-[#8ad8ee] hover:border-[#6ce5ff] hover:text-white transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Separate Dropdowns for OpenCode and Gemini API */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {/* Dropdown 1: OpenCode */}
        <div
          className={`rounded border p-2 transition-all ${
            provider === 'opencode'
              ? 'border-[#6ce5ff] bg-[#041d2c]/80 shadow-[0_0_12px_rgba(92,225,255,0.18)]'
              : 'border-[#5ce1ff]/25 bg-[#020d15]/80'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <label className="flex items-center gap-1.5 text-[10px] font-orbitron tracking-[0.14em] text-[#9de8ff]">
              <Cpu className="w-3 h-3 text-[#6ce5ff]" />
              OPENCODE (HEAVY / CLOUD)
            </label>
            <span className="flex items-center gap-1.5 text-[9px] font-mono-hud text-[#8ad8ee]/80">
              <span className={`w-1.5 h-1.5 rounded-full ${statusColor}`} />
              {statusText}
            </span>
          </div>
          <select
            value={opencodeList.length > 0 ? settings?.opencodeModel || opencodeList[0].id : ''}
            onChange={(e) => selectOpencodeModel(e.target.value)}
            disabled={opencodeList.length === 0}
            className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#d6f6ff] font-mono-hud focus:outline-none focus:border-[#6ce5ff] disabled:opacity-65"
          >
            {opencodeList.length === 0 ? (
              <option value="" disabled>
                {opencodeStatus?.status === 'probing'
                  ? 'Testing OpenCode free models...'
                  : 'No OpenCode models available'}
              </option>
            ) : (
              Object.entries(
                opencodeList.reduce((acc, m) => {
                  const g = m.group || 'OpenCode';
                  if (!acc[g]) acc[g] = [];
                  acc[g].push(m);
                  return acc;
                }, {})
              ).map(([groupLabel, items]) => (
                <optgroup key={groupLabel} label={groupLabel}>
                  {items.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.id})
                    </option>
                  ))}
                </optgroup>
              ))
            )}
          </select>
          {opencodeList.length === 0 && opencodeStatus?.lastError && (
            <div
              className="mt-1 text-[9px] font-mono-hud text-amber-300/80 truncate"
              title={opencodeStatus.lastError}
            >
              {opencodeStatus.lastError}
            </div>
          )}
        </div>

        {/* Dropdown 2: Gemini API */}
        <div
          className={`rounded border p-2 transition-all ${
            provider === 'gemini'
              ? 'border-[#6ce5ff] bg-[#041d2c]/80 shadow-[0_0_12px_rgba(92,225,255,0.18)]'
              : 'border-[#5ce1ff]/25 bg-[#020d15]/80'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <label className="flex items-center gap-1.5 text-[10px] font-orbitron tracking-[0.14em] text-[#9de8ff]">
              <Zap className="w-3 h-3 text-[#6ce5ff]" />
              GEMINI API (SMALL / DIRECT)
            </label>
            <span className="text-[9px] font-mono-hud text-[#6ce5ff]/70">
              {geminiList.length} MODELS
            </span>
          </div>
          <select
            value={settings?.geminiModel || 'gemini-flash-lite-latest'}
            onChange={(e) => selectGeminiModel(e.target.value)}
            className="w-full bg-[#03131d] border border-[#5ce1ff]/30 rounded px-2.5 py-1.5 text-xs text-[#d6f6ff] font-mono-hud focus:outline-none focus:border-[#6ce5ff]"
          >
            {geminiList.length === 0 ? (
              <option value="gemini-flash-lite-latest">gemini-flash-lite-latest</option>
            ) : (
              geminiList.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.id})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      <div className="text-[10px] font-mono-hud text-[#7ab8cc]/80 flex flex-wrap items-center justify-between gap-2">
        <span>
          ACTIVE FOR CHAT & VOICE:{' '}
          <strong className="text-[#9ef2ff]">
            {provider === 'auto'
              ? `AUTO (${settings?.geminiModel} / ${settings?.opencodeModel})`
              : provider === 'opencode'
              ? `OPENCODE → ${settings?.opencodeModel}`
              : `GEMINI API → ${settings?.geminiModel}`}
          </strong>
        </span>
        {settings?.voiceAutoSpeak && <span className="text-[#6ce5ff]">ELEVENLABS VOICE SYNCED</span>}
      </div>
    </div>
  );
}
