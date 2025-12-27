import React from "react";
export interface ModalProps {
    title?: string;
    message?: React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    onConfirm?: () => void;
    onCancel?: () => void;
}
export declare function Modal({ title, message, confirmText, cancelText, onConfirm, onCancel }: ModalProps): import("react/jsx-runtime").JSX.Element;
export default Modal;
