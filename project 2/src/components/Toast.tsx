import { useEffect, useState } from 'react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
  id: number;
  message: string;
  type: ToastType;
}

let toastId = 0;
const listeners: ((toasts: Toast[]) => void)[] = [];
let currentToasts: Toast[] = [];

export function showToast(message: string, type: ToastType = 'info') {
  const toast: Toast = { id: ++toastId, message, type };
  currentToasts = [...currentToasts, toast];
  listeners.forEach((l) => l(currentToasts));
  setTimeout(() => {
    currentToasts = currentToasts.filter((t) => t.id !== toast.id);
    listeners.forEach((l) => l(currentToasts));
  }, 3500);
}

export function ToastContainer() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    listeners.push(setToasts);
    return () => {
      const idx = listeners.indexOf(setToasts);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }, []);

  const colors: Record<ToastType, string> = {
    success: 'border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-200',
    error: 'border-red-500/40 bg-red-500/10 text-red-300',
    info: 'border-violet-500/40 bg-violet-500/10 text-violet-200',
    warning: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`glass-card px-4 py-3 text-sm border ${colors[t.type]} animate-fade-in pointer-events-auto max-w-sm`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
