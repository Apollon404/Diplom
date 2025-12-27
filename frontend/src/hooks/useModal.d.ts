import type { ReactNode } from "react";
export type ModalOptions = {
    title?: string;
    message?: ReactNode;
    confirmText?: string;
    cancelText?: string;
};
export declare function useModal(): {
    visible: boolean;
    options: ModalOptions;
    show: (opts: ModalOptions) => Promise<boolean>;
    confirm: () => void;
    cancel: () => void;
};
