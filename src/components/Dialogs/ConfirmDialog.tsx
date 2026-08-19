import { Dialog } from "./Dialog";

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirmer",
  danger = true,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p style={{ fontSize: 13 }}>{message}</p>
      <div className="dialog-actions">
        <button className="btn" onClick={onClose}>Annuler</button>
        <button
          className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
