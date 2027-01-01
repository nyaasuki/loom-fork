import { createContext, type ReactNode, useCallback, useContext, useState } from "react";

const ToastContext = createContext<(message: string) => void>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly { id: string; message: string }[]>([]);
  const show = useCallback((message: string) => {
    const id = crypto.randomUUID();
    setToasts((current) => [...current, { id, message }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 3500);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      <div aria-live="polite" className="fixed right-4 bottom-4 z-50 flex flex-col gap-2">
        {toasts.map(({ id, message }) => (
          <div key={id} className="bg-ink text-surface rounded-md px-4 py-2.5 shadow-lg">
            {message}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
