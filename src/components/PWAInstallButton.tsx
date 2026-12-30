import {useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({compact = false}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] text-white font-medium transition-colors hover:bg-[var(--accent-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'w-full px-4 py-2.5 text-sm min-h-[44px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" strokeWidth={2} />
        <span>Instalo aplikacionin</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--ink)] font-medium transition-colors hover:bg-[var(--surface-hover)] whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'w-full px-4 py-2.5 text-sm min-h-[44px]'
          }`}
        >
          <Share className="w-4 h-4 shrink-0" strokeWidth={1.8} />
          <span>Instalo në iPhone</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--ink)] shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-lg font-semibold leading-tight">Instalo Valë në iPhone ose iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 -m-2 text-[var(--ink-muted)] hover:text-[var(--ink)] min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
                  aria-label="Mbyll"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-[var(--ink-muted)] leading-relaxed">
                <li>
                  1. Prekni butonin <span className="font-semibold text-[var(--ink)]">Ndaj (Share)</span> në fund të Safari.
                </li>
                <li>
                  2. Zgjidhni opsionin <span className="font-semibold text-[var(--ink)]">Shto në ekranin kryesor</span>.
                </li>
                <li>
                  3. Prekni <span className="font-semibold text-[var(--ink)]">Shto</span> për ta hapur si aplikacion pa reklama dhe offline.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-strong)] transition-colors min-h-[44px] cursor-pointer"
              >
                E kuptova
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
