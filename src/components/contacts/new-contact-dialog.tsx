"use client";
import { ProfileDialog } from "./profile-dialog";

export function NewContactDialog({
  onClose,
  onCreated,
  onOpenExisting,
}: {
  onClose: () => void;
  onCreated: (contactId: string) => void;
  onOpenExisting: (contactId: string) => void;
}) {
  return (
    <ProfileDialog
      onClose={onClose}
      onSaved={onCreated}
      onExisting={onOpenExisting}
    />
  );
}
