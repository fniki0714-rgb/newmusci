import {Headphones, RotateCcw, Sliders} from 'lucide-react';
import {EQ_LABELS, EQ_PRESETS} from '../lib/audioEngine';
import type {EqSettings} from '../types/music';
import {SpectrumCanvas} from './SpectrumCanvas';

interface EqualizerViewProps {
  settings: EqSettings;
  isPlaying: boolean;
  backgroundSafe: boolean;
  onToggleBackgroundSafe: () => void;
  onChange: (next: EqSettings) => void;
}

export function EqualizerView({
  settings,
  isPlaying,
  backgroundSafe,
  onToggleBackgroundSafe,
  onChange,
}: EqualizerViewProps) {
  const handleBandChange = (index: number, value: number) => {
    const nextGains = [...settings.gains];
    nextGains[index] = value;
    onChange({
      ...settings,
      enabled: true,
      presetId: 'custom',
      gains: nextGains,
    });
  };

  const handlePreset = (presetId: string) => {
    const preset = EQ_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({
      enabled: true,
      presetId: preset.id,
      preampDb: preset.preampDb,
      gains: [...preset.gains],
    });
  };

  const handleReset = () => {
    handlePreset('flat');
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink)]">
            Barazimi audio
          </h1>
          <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
            Rregulloni 7 brezat e frekuencës në kohë reale për tingull të përshtatur me kufjet ose altoparlantin.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChange({...settings, enabled: !settings.enabled})}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors min-h-[42px] whitespace-nowrap cursor-pointer ${
              settings.enabled && !backgroundSafe
                ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)]'
                : 'border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>{settings.enabled && !backgroundSafe ? 'EQ Aktiv' : 'EQ Joaktiv'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors min-h-[42px] whitespace-nowrap cursor-pointer"
            title="Rivendos barazimin"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Rivendos</span>
          </button>
        </div>
      </div>

      {/* Background Safe Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[var(--ink)]">
              Dëgjim në sfond (Snapchat, Instagram, WhatsApp)
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)] leading-relaxed">
              {backgroundSafe
                ? 'Aktiv: muzika luhet direkt nga sistemi i telefonit që të mos ndalet kur kaloni në aplikacione të tjera ose kur bllokoni ekranin. Barazimi me 7 breza është i anashkaluar për qëndrueshmëri maksimale.'
                : 'Joaktiv: barazimi audio me 7 breza është aktiv. Në disa telefona (sidomos iPhone), kalimi në aplikacione të tjera mund ta pezullojë tingullin.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleBackgroundSafe}
          className={`px-4 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer ${
            backgroundSafe
              ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)]'
              : 'border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--ink)] hover:bg-[var(--surface-hover)]'
          }`}
        >
          {backgroundSafe ? 'Në sfond: Aktiv' : 'Aktivizo sfondin'}
        </button>
      </div>

      {/* Live Spectrum Panel */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] mb-4">
          <span>{backgroundSafe ? 'Vala audio në kohë reale' : 'Spektri i frekuencave në kohë reale'}</span>
          <span className="font-mono-tabular">
            {backgroundSafe
              ? 'Audio direkt i telefonit'
              : settings.enabled
                ? `Para-amplifikim ${settings.preampDb >= 0 ? '+' : ''}${settings.preampDb} dB`
                : 'Bypass'}
          </span>
        </div>
        <SpectrumCanvas isPlaying={isPlaying} height={84} barCount={40} />
      </div>

      {/* Presets Segmented Selector */}
      <div>
        <h2 className="text-sm font-medium text-[var(--ink-muted)] mb-3">Profile të gatshme</h2>
        <div className="flex flex-wrap gap-2">
          {EQ_PRESETS.map((preset) => {
            const active = settings.enabled && settings.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handlePreset(preset.id)}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors min-h-[42px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-white'
                    : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-elevated)]'
                }`}
                title={preset.description}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 7-Band Sliders */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
          <div className="min-w-0">
            <div className="text-sm font-medium text-[var(--ink)]">Para-amplifikim (Preamp)</div>
            <div className="text-xs text-[var(--ink-muted)]">Kontroll i nivelit të përgjithshëm të zërit</div>
          </div>
          <div className="flex items-center gap-3 w-40 sm:w-56 shrink-0">
            <input
              type="range"
              min={-10}
              max={6}
              step={1}
              value={settings.preampDb}
              onChange={(e) =>
                onChange({...settings, enabled: true, preampDb: Number(e.target.value)})
              }
              className="vale-slider flex-1"
              aria-label="Para-amplifikim"
            />
            <span className="font-mono-tabular text-xs text-[var(--ink-muted)] w-12 text-right">
              {settings.preampDb >= 0 ? `+${settings.preampDb}` : settings.preampDb} dB
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
          {EQ_LABELS.map((label, idx) => {
            const val = settings.gains[idx] ?? 0;
            return (
              <div key={label} className="flex items-center gap-4">
                <span className="font-mono-tabular text-xs font-medium text-[var(--ink-muted)] w-14 shrink-0">
                  {label}
                </span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={val}
                  onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                  disabled={!settings.enabled}
                  className="vale-slider flex-1 disabled:opacity-40"
                  aria-label={`Frekuenca ${label}`}
                />
                <span
                  className={`font-mono-tabular text-xs w-14 text-right shrink-0 ${
                    val === 0
                      ? 'text-[var(--ink-subtle)]'
                      : 'text-[var(--accent)] font-medium'
                  }`}
                >
                  {val > 0 ? `+${val}` : val} dB
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
