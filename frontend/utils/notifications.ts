type ToastListener = (message: string) => void;

const toastListeners = new Set<ToastListener>();

export const showToast = (message: string): void => {
  toastListeners.forEach(listener => listener(message));
};

export const subscribeToToasts = (listener: ToastListener): (() => void) => {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
};
