import { useCallback, useState } from "react";
import type { ReactNode } from "react";

export type ModalOptions = {
  title?: string;
  message?: ReactNode;
  confirmText?: string;
  cancelText?: string;
};

export function useModal() {
  const [visible, setVisible] = useState(false);
  const [options, setOptions] = useState<ModalOptions>({});
  const [resolveFn, setResolveFn] = useState<(v: boolean) => void>(() => () => {});

  const show = useCallback((opts: ModalOptions) => {
    setOptions(opts);
    setVisible(true);
    return new Promise<boolean>((resolve) => {
      setResolveFn(() => resolve);
    });
  }, []);

  const confirm = useCallback(() => {
    setVisible(false);
    resolveFn(true);
  }, [resolveFn]);

  const cancel = useCallback(() => {
    setVisible(false);
    resolveFn(false);
  }, [resolveFn]);

  return { visible, options, show, confirm, cancel };
}
