import React, { useState, useRef, useEffect } from 'react';
import { RefreshCw, ChevronDown, Volume2, VolumeX, Cpu, Zap } from 'lucide-react';

/**
 * Compact inline Model & Voice Picker matching the Claude/ChatGPT composer dropdown.
 * Opens a popover with Auto/OpenCode/Gemini routing, both model dropdowns, and ElevenLabs voice controls.
 */
export default function ModelSelector({
  settings,
  models,
  voices,
  opencodeStatus,
  onUpdateSettings,
  onRefreshModels,
  refreshing,
  popoverPlacement = 'top', // 'top' | 'bottom'
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const provider = settings?.provider || 'auto';
  const opencodeList = models?.opencode || [];
  const geminiList = models?.gemini || [];

  const activeModelId =
    provider === 'gemini'
      ? settings?.geminiModel || 'gemini-flash-lite-latest'
      : settings?.opencodeModel || 'mimo-v2.6-flash-free';

  const findLabel = () => {
    if (provider === 'auto') {
      const oc = opencodeList.find((m) => m.id === settings?.opencodeModel);
      return `Auto · ${oc?.name || settings?.opencodeModel || 'OpenCode'}`;
    }
    if (provider === 'gemini') {
      const gm = geminiList.find((m) => m.id === settings?.geminiModel);
      return gm?.name || settings?.geminiModel || 'Gemini';
    }
    const oc = opencodeList.find((m) => m.id === settings?.opencodeModel);
    return oc?.name || activeModelId;
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] text-[#c5c5c2] hover:text-[#ececec] hover:bg-[#353533] transition-colors cursor-pointer max-w-[210px]"
        title="Select model, provider & voice"
      >
        <span className="truncate">{findLabel()}</span>
        <ChevronDown className="w-3.5 h-3.5 text-[#9b9b99] shrink-0" />
      </button>

      {open && (
        <div
          className={`absolute right-0 z-50 w-[330px] sm:w-[370px] rounded-xl bg-[#262625] border border-white/[0.12] shadow-2xl p-3.5 space-y-3 text-left ${
            popoverPlacement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          {/* Routing Mode + Refresh */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-[#1b1b1a] p-0.5 rounded-lg border border-white/[0.06]">
              {[
                { id: 'auto', label: 'Auto' },
                { id: 'opencode', label: 'OpenCode' },
                { id: 'gemini', label: 'Gemini' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateSettings({ provider: m.id })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    provider === m.id
                      ? 'bg-[#353533] text-[#ececec]'
                      : 'text-[#9b9b99] hover:text-[#ececec]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onRefreshModels}
              disabled={refreshing}
              title="Refresh live models"
              className="p-1.5 rounded-lg border border-white/[0.08] text-[#9b9b99] hover:text-[#ececec] hover:bg-[#353533] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* OpenCode Model */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#9b9b99]">
              <span className="flex items-center gap-1.5">
                <Cpu className="w-3 h-3 text-[#d97757]" />
                OpenCode (Heavy / Cloud)
              </span>
              <span className="flex items-center gap-1 text-[10px]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    opencodeStatus?.status === 'ready' ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                {opencodeStatus?.status === 'ready' ? 'Ready' : 'Unconfigured'}
              </span>
            </div>
            <select
              value={settings?.opencodeModel || 'mimo-v2.6-flash-free'}
              onChange={(e) =>
                onUpdateSettings({ provider: 'opencode', opencodeModel: e.target.value })
              }
              className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] focus:outline-none focus:border-[#d97757]"
            >
              {opencodeList.length === 0 ? (
                <option value={settings?.opencodeModel || 'mimo-v2.6-flash-free'}>
                  {settings?.opencodeModel || 'mimo-v2.6-flash-free'}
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
          </div>

          {/* Gemini Model */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#9b9b99]">
              <span className="flex items-center gap-1.5">
                <Zap className="w-3 h-3 text-emerald-400" />
                Gemini API (Fast / Direct)
              </span>
              <span className="text-[10px]">{geminiList.length} models</span>
            </div>
            <select
              value={settings?.geminiModel || 'gemini-flash-lite-latest'}
              onChange={(e) =>
                onUpdateSettings({ provider: 'gemini', geminiModel: e.target.value })
              }
              className="w-full bg-[#1b1b1a] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ececec] focus:outline-none focus:border-[#d97757]"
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

          {/* Voice Settings */}
          <div className="pt-2 border-t border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => onUpdateSettings({ voiceAutoSpeak: !settings?.voiceAutoSpeak })}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1b1b1a] border border-white/[0.08] text-[11px] text-[#d4d4d2] hover:text-white cursor-pointer"
              >
                {settings?.voiceAutoSpeak ? (
                  <Volume2 className="w-3.5 h-3.5 text-[#d97757]" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-[#7c7c7a]" />
                )}
                Auto-Speak: {settings?.voiceAutoSpeak ? 'On' : 'Off'}
              </button>

              <span className="text-[11px] text-[#9b9b99]">
                Pace {Number(settings?.voiceSpeed ?? 1.06).toFixed(2)}x
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={settings?.voiceId || 'onwK4e9ZLuTAKqWW03F9'}
                onChange={(e) => onUpdateSettings({ voiceId: e.target.value })}
                className="bg-[#1b1b1a] border border-white/[0.08] rounded-lg px-2 py-1 text-[11px] text-[#ececec] focus:outline-none"
              >
                {(voices || []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.accent})
                  </option>
                ))}
              </select>

              <select
                value={settings?.voicePreset || 'natural'}
                onChange={(e) => onUpdateSettings({ voicePreset: e.target.value })}
                className="bg-[#1b1b1a] border border-white/[0.08] rounded-lg px-2 py-1 text-[11px] text-[#ececec] focus:outline-none"
              >
                <option value="natural">Natural</option>
                <option value="cinematic">Cinematic</option>
                <option value="crisp">Crisp</option>
              </select>
            </div>

            <input
              type="range"
              min="0.75"
              max="1.20"
              step="0.02"
              value={settings?.voiceSpeed ?? 1.06}
              onChange={(e) => onUpdateSettings({ voiceSpeed: Number(e.target.value) })}
              className="w-full accent-[#d97757] cursor-pointer"
            />
          </div>
        </div>
      )}
    </div>
  );
}
