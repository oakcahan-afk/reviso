import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { findSheetForNode } from '../../db/studySheets';
import { Modal } from '../common/Modal';
import { StudySheetEditor } from './StudySheetEditor';

export interface StudySheetModalProps {
  open: boolean;
  chapterId: string;
  subchapterId?: string | null;
  nodeName: string;
  onClose: () => void;
}

export function StudySheetModal({
  open,
  chapterId,
  subchapterId = null,
  nodeName,
  onClose,
}: StudySheetModalProps) {
  const [saving, setSaving] = useState(false);

  if (!open && saving) {
    setSaving(false);
  }

  const sheetResult = useLiveQuery(async () => {
    if (!open) return null;
    const all = await db.studySheets.toArray();
    return findSheetForNode(all, chapterId, subchapterId ?? null) ?? null;
  }, [open, chapterId, subchapterId]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Fiche de synthèse — ${nodeName}`}
      size="xl"
      closeDisabled={saving}
    >
      {sheetResult === undefined ? (
        <p className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
          Chargement…
        </p>
      ) : (
        <StudySheetEditor
          key={`${chapterId}:${subchapterId ?? ''}:${sheetResult?.id ?? 'new'}`}
          chapterId={chapterId}
          subchapterId={subchapterId}
          defaultTitle={nodeName}
          sheet={sheetResult}
          onSubmittingChange={setSaving}
          onSaved={() => {
            setSaving(false);
          }}
          onDeleted={() => {
            setSaving(false);
            onClose();
          }}
          onCancel={onClose}
        />
      )}
    </Modal>
  );
}
