import React from "react";

export interface ModalProps {
  title?: string;
  message?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
}

export function Modal({ title, message, confirmText = "OK", cancelText = "Cancel", onConfirm, onCancel }: ModalProps) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
      <div style={{ background: "#fff", borderRadius: 8, padding: 20, width: 480, maxWidth: "90%", boxShadow: "0 8px 24px rgba(0,0,0,0.2)" }}>
        {title && <h3 style={{ marginTop: 0 }}>{title}</h3>}
        <div style={{ margin: "12px 0" }}>{message}</div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          {onCancel && (
            <button onClick={onCancel} style={{ padding: "0.5rem 1rem" }}>{cancelText}</button>
          )}
          {onConfirm && (
            <button onClick={onConfirm} style={{ padding: "0.5rem 1rem", background: "#4f46e5", color: "#fff", border: "none", borderRadius: 4 }}>{confirmText}</button>
          )}
        </div>
      </div>
    </div>
  );
}

export default Modal;
