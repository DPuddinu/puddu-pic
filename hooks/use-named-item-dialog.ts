'use client';

import { useState } from 'react';

export type NamedItemDialogState<T> =
  | { readonly mode: 'create' }
  | { readonly mode: 'rename'; readonly item: T }
  | null;

export function useNamedItemDialog<T>() {
  const [nameDialog, setNameDialog] = useState<NamedItemDialogState<T>>(null);
  const [nameInput, setNameInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [itemToDelete, setItemToDelete] = useState<T | null>(null);

  function openCreate() {
    setNameInput('');
    setNameDialog({ mode: 'create' });
  }

  function openRename(item: T, currentName: string) {
    setNameInput(currentName);
    setNameDialog({ mode: 'rename', item });
  }

  function closeDialog() {
    setNameDialog(null);
    setNameInput('');
  }

  async function submitName(
    onCreate: (name: string) => Promise<unknown>,
    onRename: (item: T, name: string) => Promise<unknown>
  ) {
    const trimmed = nameInput.trim();
    if (!trimmed || !nameDialog) return;
    setIsSubmitting(true);
    const submit =
      nameDialog.mode === 'create' ? onCreate(trimmed) : onRename(nameDialog.item, trimmed);
    await submit
      .then(() => {
        closeDialog();
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  }

  async function confirmDelete(getId: (item: T) => string, onDelete: (id: string) => Promise<unknown>) {
    if (!itemToDelete) return;
    const item = itemToDelete;
    setItemToDelete(null);
    setDeletingId(getId(item));
    await onDelete(getId(item)).finally(() => {
      setDeletingId(null);
    });
  }

  return {
    nameDialog,
    nameInput,
    setNameInput,
    isSubmitting,
    deletingId,
    itemToDelete,
    setItemToDelete,
    openCreate,
    openRename,
    closeDialog,
    submitName,
    confirmDelete,
  };
}
