import { useCallback, useState } from 'react';
import { useToast } from '@renderer/contexts/ToastContext';

interface UseAssetActionsParams {
  currentPath: string;
  onChanged: () => void | Promise<void>;
}

export function useAssetActions({ currentPath, onChanged }: UseAssetActionsParams) {
  const { showToast } = useToast();
  // Picked files still in iCloud, and the folder they were meant for.
  const [waiting, setWaiting] = useState<{ message: string; paths: string[]; folder: string } | null>(null);

  const importPaths = useCallback(async (sourcePaths: string[], targetFolder: string) => {
    const res = await window.api.fileImport({ sourcePaths, targetFolder, reportNotDownloaded: true });
    setWaiting(res.notDownloaded ? { message: res.error ?? '', paths: res.notDownloaded, folder: targetFolder } : null);
    if (res.error && !res.notDownloaded) {
      showToast(res.error, 'error');
      return;
    }
    if (res.importedFiles.length === 0) return;
    showToast(`Imported ${res.importedFiles.length} file${res.importedFiles.length === 1 ? '' : 's'}`, 'success');
    await onChanged();
  }, [onChanged, showToast]);

  const importFiles = useCallback(async () => {
    const dialog = await window.api.dialogOpen({
      multiSelections: true,
      filters: [{ name: 'All Files', extensions: ['*'] }],
    });
    if (dialog.canceled || dialog.filePaths.length === 0) return;
    await importPaths(dialog.filePaths, currentPath);
  }, [currentPath, importPaths]);

  const retryImport = useCallback(async () => {
    if (waiting) await importPaths(waiting.paths, waiting.folder);
  }, [waiting, importPaths]);

  const dismissWaiting = useCallback(() => setWaiting(null), []);

  const createFolder = useCallback(async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const sep = currentPath.includes('\\') ? '\\' : '/';
    const target = currentPath.replace(/[\\/]$/, '') + sep + trimmed;
    const res = await window.api.fileCreateFolder({ path: target });
    if (!res.success) {
      showToast(res.error ?? 'Failed to create folder', 'error');
      return;
    }
    await onChanged();
  }, [currentPath, onChanged, showToast]);

  const renameNode = useCallback(async (oldPath: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const res = await window.api.fileRename({ oldPath, newName: trimmed });
    if (!res.success) {
      showToast(res.error ?? 'Failed to rename', 'error');
      return;
    }
    await onChanged();
  }, [onChanged, showToast]);

  const moveNode = useCallback(async (sourcePath: string, targetFolderPath: string) => {
    if (sourcePath === targetFolderPath) return;
    const res = await window.api.fileMove({ sourcePath, targetFolderPath });
    if (!res.success) {
      showToast(res.error ?? 'Failed to move', 'error');
      return;
    }
    await onChanged();
  }, [onChanged, showToast]);

  const deleteNode = useCallback(async (targetPath: string, recursive: boolean) => {
    const res = await window.api.fileDelete({ path: targetPath, recursive });
    if (!res.success) {
      showToast(res.error ?? 'Failed to delete', 'error');
      return;
    }
    await onChanged();
  }, [onChanged, showToast]);

  return { importFiles, createFolder, renameNode, moveNode, deleteNode, waiting, retryImport, dismissWaiting };
}
