import { useEffect, useState } from 'react';
import {
  HierarchyError,
  getDeletionImpact,
  type DeletionImpact,
} from '../../db/hierarchy';
import type { HierarchyNode } from '../../types';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { formatDeletionImpact } from './labels';

export interface DeleteNodeDialogProps {
  node: HierarchyNode | null;
  onConfirm: (node: HierarchyNode) => Promise<void>;
  onClose: () => void;
}

function DeleteNodeDialogContent({
  node,
  onConfirm,
  onClose,
}: {
  node: HierarchyNode;
  onConfirm: (node: HierarchyNode) => Promise<void>;
  onClose: () => void;
}) {
  const [impact, setImpact] = useState<DeletionImpact | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getDeletionImpact(node.id)
      .then((result) => {
        if (!cancelled) {
          setImpact(result);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof HierarchyError
              ? err.message
              : "Impossible de calculer l'impact de la suppression.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [node.id]);

  const loadingImpact = impact === null && error === null;
  const description = impact
    ? formatDeletionImpact(node.name, impact)
    : error
      ? 'Suppression indisponible.'
      : "Calcul de l'impact…";

  const handleConfirm = async () => {
    if (!impact || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await onConfirm(node);
      onClose();
    } catch (err) {
      setError(
        err instanceof HierarchyError
          ? err.message
          : 'Impossible de supprimer cet élément.',
      );
      setDeleting(false);
    }
  };

  return (
    <ConfirmDialog
      open
      title="Supprimer"
      description={description}
      confirmLabel="Confirmer"
      cancelLabel="Annuler"
      destructive
      loading={deleting}
      confirmDisabled={loadingImpact || !impact}
      error={error}
      onConfirm={() => void handleConfirm()}
      onCancel={onClose}
    />
  );
}

export function DeleteNodeDialog({
  node,
  onConfirm,
  onClose,
}: DeleteNodeDialogProps) {
  if (!node) return null;

  return (
    <DeleteNodeDialogContent
      key={node.id}
      node={node}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
