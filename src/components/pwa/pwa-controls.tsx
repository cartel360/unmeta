'use client';
import { useEffect, useRef, useState } from 'react';
import { Download, Check, WifiOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
function standalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}
export function PwaControls() {
  const [registered, setRegistered] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ios, setIos] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (
      process.env.NODE_ENV !== 'production' ||
      !('serviceWorker' in navigator) ||
      !window.isSecureContext
    )
      return;
    let active = true;
    let registration: ServiceWorkerRegistration | undefined;
    const candidateListeners = new Map<ServiceWorker, () => void>();
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      if (active) setPrompt(event as InstallPrompt);
    };
    const onInstalled = () => {
      if (active) {
        setInstalled(true);
        setPrompt(null);
        dialog.current?.close();
      }
    };
    const onOnline = () => {
      if (active) setOnline(navigator.onLine);
    };
    const display = window.matchMedia('(display-mode: standalone)');
    const onDisplay = () => {
      if (active) setInstalled(standalone());
    };
    const watch = () => {
      if (active && registration?.waiting) setUpdateReady(true);
      const candidate = registration?.installing;
      if (!candidate || candidateListeners.has(candidate)) return;
      const changed = () => {
        if (!active) return;
        if (candidate.state === 'installed' && registration?.active) setUpdateReady(true);
        if (candidate.state === 'redundant' && !registration?.active) setFailed(true);
      };
      candidateListeners.set(candidate, changed);
      candidate.addEventListener('statechange', changed);
      changed();
    };
    let lastCheck = Date.now();
    const onVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        Date.now() - lastCheck > 60000
      ) {
        lastCheck = Date.now();
        void registration?.update().catch(() => {});
      }
    };
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    display.addEventListener('change', onDisplay);
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        if (!active) return;
        registration = reg;
        setRegistered(true);
        setInstalled(standalone());
        setOnline(navigator.onLine);
        setIos(
          /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
        );
        reg.addEventListener('updatefound', watch);
        watch();
        void navigator.serviceWorker.ready.then(() => {
          if (active) setOfflineReady(true);
        });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      display.removeEventListener('change', onDisplay);
      registration?.removeEventListener('updatefound', watch);
      for (const [candidate, listener] of candidateListeners)
        candidate.removeEventListener('statechange', listener);
    };
  }, []);
  async function install() {
    if (prompt) {
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice.outcome === 'accepted') setInstalled(true);
      } catch {
        dialog.current?.showModal();
      } finally {
        setPrompt(null);
      }
    } else dialog.current?.showModal();
  }
  if (!registered && !failed) return null;
  return (
    <div className="pwa-controls">
      <div className="pwa-status" role="status">
        {failed ? (
          <span>Offline setup could not finish. Reopen the app while online to try again.</span>
        ) : offlineReady ? (
          <>
            <span className="pwa-status-label">
              {online ? <Check size={14} /> : <WifiOff size={14} />}
              {online ? 'Available offline' : 'Offline mode'}
            </span>
            {updateReady && (
              <span className="pwa-update-note">
                Update ready. Finish your work, then close all Unmeta windows and reopen to update.
              </span>
            )}
          </>
        ) : (
          <span>Preparing offline use…</span>
        )}
      </div>
      {registered && !installed && (
        <Button variant="secondary" size="sm" onClick={() => void install()}>
          <Download size={14} />
          Install app
        </Button>
      )}
      <dialog ref={dialog} className="pwa-dialog" aria-labelledby="pwa-install-heading">
        <div className="pwa-dialog-heading">
          <h2 id="pwa-install-heading">Install Unmeta</h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close install instructions"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </Button>
        </div>
        <p>Keep Unmeta on your device and use the tools offline once setup is complete.</p>
        <p>
          {ios
            ? 'Tap Share, choose Add to Home Screen, then tap Add.'
            : 'Open your browser’s menu and choose Install Unmeta, Install app, Add to Home Screen, or Add to Dock. Your browser may also show an install icon beside the address bar.'}
        </p>
        <p className="pwa-dialog-note">
          Availability depends on your browser. Your images and documents stay in the current
          session and are never saved by the app.
        </p>
        <Button variant="secondary" onClick={() => dialog.current?.close()}>
          Got it
        </Button>
      </dialog>
    </div>
  );
}
