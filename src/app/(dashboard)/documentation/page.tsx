"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  LayoutGrid,
  List,
  Loader2,
  MoreVertical,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
import type { DocFile, DocFolder } from "@/types/database";
import { normalizeSearchText } from "@/lib/vr-production/sdd-referentiel";
import { PdfPreviewModal } from "@/components/documentation/PdfPreviewModal";
import { cn } from "@/lib/utils";

const DOC_BUCKET = "documentation-pdfs";
const MAX_PDF_SIZE_BYTES = 15 * 1024 * 1024; // 15 Mo

type ViewMode = "grid" | "list";

type ActionTarget =
  | { kind: "folder"; item: DocFolder }
  | { kind: "file"; item: DocFile };

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 o";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function formatDateFr(iso: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function sanitizeStorageFilename(rawName: string): string {
  const withoutExt = rawName.replace(/\.pdf$/i, "");
  const ascii = withoutExt
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${ascii || "document"}.pdf`;
}

function isPdfFile(file: File): boolean {
  return (
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
  );
}

interface SupabaseFetchErrorDetail {
  table: string;
  code: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

export default function DocumentationPage() {
  const { user, role, canEdit, isSuperAdmin, supabaseConfigured } = useAuth();

  // Droits d'écriture autorisés aux éditeurs, administrateurs et super-administrateur
  const canManageDocs =
    canEdit || isSuperAdmin || role === "editeur" || role === "super_admin";

  const [folders, setFolders] = useState<DocFolder[]>([]);
  const [files, setFiles] = useState<DocFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchErrors, setFetchErrors] = useState<SupabaseFetchErrorDetail[]>(
    []
  );

  // Navigation & affichage Explorateur
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  // Upload PDF & Drag & Drop (Admin uniquement)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  // Menus & Modales (Admin uniquement)
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [renameTarget, setRenameTarget] = useState<ActionTarget | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ActionTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Aperçu PDF (tous les utilisateurs authentifiés)
  const [previewFile, setPreviewFile] = useState<DocFile | null>(null);
  const [previewSignedUrl, setPreviewSignedUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(
    null
  );

  // Toast
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Ferme le menu d'actions au clic extérieur
  useEffect(() => {
    if (!openMenuKey) return;
    const handleClickOutside = () => setOpenMenuKey(null);
    window.addEventListener("click", handleClickOutside);
    return () => window.removeEventListener("click", handleClickOutside);
  }, [openMenuKey]);

  const fetchTree = useCallback(async () => {
    setFetchErrors([]);
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    try {
      const [foldersRes, filesRes] = await Promise.all([
        supabase
          .from("doc_folders")
          .select("*")
          .order("name", { ascending: true }),
        supabase
          .from("doc_files")
          .select("*")
          .order("name", { ascending: true }),
      ]);

      const nextErrors: SupabaseFetchErrorDetail[] = [];

      if (foldersRes.error) {
        nextErrors.push({
          table: "public.doc_folders",
          code: foldersRes.error.code || "UNKNOWN",
          message: foldersRes.error.message || "Erreur sans message",
          details: foldersRes.error.details,
          hint: foldersRes.error.hint,
        });
      }

      if (filesRes.error) {
        nextErrors.push({
          table: "public.doc_files",
          code: filesRes.error.code || "UNKNOWN",
          message: filesRes.error.message || "Erreur sans message",
          details: filesRes.error.details,
          hint: filesRes.error.hint,
        });
      }

      if (nextErrors.length > 0) {
        setFetchErrors(nextErrors);
        return;
      }

      setFolders((foldersRes.data as DocFolder[]) ?? []);
      setFiles((filesRes.data as DocFile[]) ?? []);
    } finally {
      setLoading(false);
    }
  }, [supabaseConfigured]);

  useEffect(() => {
    void fetchTree();

    if (!supabaseConfigured) return;
    const supabase = createClient();
    if (!supabase) return;

    const channel = supabase
      .channel("univeresante-documentation-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "doc_folders" },
        () => void fetchTree()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "doc_files" },
        () => void fetchTree()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchTree, supabaseConfigured]);

  const foldersById = useMemo(() => {
    const map = new Map<string, DocFolder>();
    folders.forEach((f) => map.set(f.id, f));
    return map;
  }, [folders]);

  // Si le dossier courant a été supprimé à distance, revient à la racine
  useEffect(() => {
    if (currentFolderId && !foldersById.has(currentFolderId) && !loading) {
      setCurrentFolderId(null);
    }
  }, [currentFolderId, foldersById, loading]);

  // Fil d'Ariane (Documentation > Dossier > Sous-dossier)
  const breadcrumbs = useMemo(() => {
    const trail: DocFolder[] = [];
    const visited = new Set<string>();
    let cursor = currentFolderId;

    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const folder = foldersById.get(cursor);
      if (!folder) break;
      trail.unshift(folder);
      cursor = folder.parent_id;
    }
    return trail;
  }, [currentFolderId, foldersById]);

  const currentFolder = currentFolderId
    ? foldersById.get(currentFolderId) ?? null
    : null;

  // Chemin lisible d'un dossier ou fichier (utile lors d'une recherche globale)
  const getFolderPathLabel = useCallback(
    (folderId: string | null): string => {
      if (!folderId) return "Documentation";
      const parts: string[] = [];
      const visited = new Set<string>();
      let cursor: string | null = folderId;

      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        const f = foldersById.get(cursor);
        if (!f) break;
        parts.unshift(f.name);
        cursor = f.parent_id;
      }
      return ["Documentation", ...parts].join(" › ");
    },
    [foldersById]
  );

  // Compteurs d'enfants directs par dossier
  const folderCounts = useMemo(() => {
    const subFolders = new Map<string, number>();
    const pdfCount = new Map<string, number>();

    folders.forEach((f) => {
      if (f.parent_id) {
        subFolders.set(f.parent_id, (subFolders.get(f.parent_id) ?? 0) + 1);
      }
    });
    files.forEach((file) => {
      if (file.folder_id) {
        pdfCount.set(file.folder_id, (pdfCount.get(file.folder_id) ?? 0) + 1);
      }
    });
    return { subFolders, pdfCount };
  }, [folders, files]);

  // Collecte récursive des descendants d'un dossier (pour confirmation & nettoyage Storage)
  const getFolderDescendants = useCallback(
    (folderId: string): { subfolderIds: string[]; descendantFiles: DocFile[] } => {
      const folderIds = new Set<string>([folderId]);
      let added = true;
      while (added) {
        added = false;
        folders.forEach((f) => {
          if (f.parent_id && folderIds.has(f.parent_id) && !folderIds.has(f.id)) {
            folderIds.add(f.id);
            added = true;
          }
        });
      }
      const subfolderIds = Array.from(folderIds).filter((id) => id !== folderId);
      const descendantFiles = files.filter(
        (file) => file.folder_id !== null && folderIds.has(file.folder_id)
      );
      return { subfolderIds, descendantFiles };
    },
    [folders, files]
  );

  const isSearching = searchQuery.trim().length > 0;

  const visibleFolders = useMemo(() => {
    if (isSearching) {
      const norm = normalizeSearchText(searchQuery);
      return folders
        .filter((f) => normalizeSearchText(f.name).includes(norm))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    }
    return folders
      .filter((f) => (f.parent_id ?? null) === currentFolderId)
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [folders, currentFolderId, isSearching, searchQuery]);

  const visibleFiles = useMemo(() => {
    if (isSearching) {
      const norm = normalizeSearchText(searchQuery);
      return files
        .filter((f) => normalizeSearchText(f.name).includes(norm))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    }
    return files
      .filter((f) => (f.folder_id ?? null) === currentFolderId)
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [files, currentFolderId, isSearching, searchQuery]);

  // Navigation arrière
  const handleGoBack = () => {
    if (!currentFolder) return;
    setCurrentFolderId(currentFolder.parent_id ?? null);
  };

  // Aperçu PDF (URL signée sur bucket privé)
  const handlePreviewPdf = async (file: DocFile) => {
    const supabase = createClient();
    if (!supabase) return;

    setPreviewFile(file);
    setPreviewSignedUrl(null);
    setLoadingPreview(true);

    try {
      const { data, error } = await supabase.storage
        .from(DOC_BUCKET)
        .createSignedUrl(file.storage_path, 3600);

      if (error || !data?.signedUrl) {
        showToast(
          "error",
          `Impossible d'ouvrir l'aperçu PDF : ${error?.message || "lien indisponible"}`
        );
        return;
      }

      setPreviewSignedUrl(data.signedUrl);
    } finally {
      setLoadingPreview(false);
    }
  };

  // Téléchargement direct d'un PDF privé
  const handleDownloadPdf = async (file: DocFile) => {
    const supabase = createClient();
    if (!supabase) return;

    setDownloadingFileId(file.id);
    try {
      const downloadFilename = file.name.toLowerCase().endsWith(".pdf")
        ? file.name
        : `${file.name}.pdf`;

      const { data, error } = await supabase.storage
        .from(DOC_BUCKET)
        .createSignedUrl(file.storage_path, 600, {
          download: downloadFilename,
        });

      if (error || !data?.signedUrl) {
        showToast(
          "error",
          `Erreur de téléchargement : ${error?.message || "lien indisponible"}`
        );
        return;
      }

      const link = document.createElement("a");
      link.href = data.signedUrl;
      link.download = downloadFilename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloadingFileId(null);
    }
  };

  // ADMIN : Créer un nouveau dossier dans le dossier courant
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageDocs) return;

    const cleanName = newFolderName.trim();
    if (!cleanName) return;

    const supabase = createClient();
    if (!supabase) return;

    setCreatingFolder(true);
    try {
      const { data, error } = await supabase
        .from("doc_folders")
        .insert({
          name: cleanName,
          parent_id: currentFolderId,
          created_by: user?.id ?? null,
        })
        .select("*")
        .single();

      if (error) {
        showToast(
          "error",
          `Impossible de créer le dossier : ${error.message}`
        );
        return;
      }

      if (data) {
        setFolders((prev) => [...prev, data as DocFolder]);
      }
      setNewFolderName("");
      setCreateFolderOpen(false);
      showToast("success", `Dossier « ${cleanName} » créé.`);
    } finally {
      setCreatingFolder(false);
    }
  };

  // ADMIN : Importer un ou plusieurs PDF dans le dossier courant
  const handleUploadFiles = async (fileList: FileList | File[]) => {
    if (!canManageDocs) return;
    const selected = Array.from(fileList);
    if (selected.length === 0) return;

    const supabase = createClient();
    if (!supabase) return;

    const validPdfs: File[] = [];
    const rejectedMessages: string[] = [];

    for (const file of selected) {
      if (!isPdfFile(file)) {
        rejectedMessages.push(`« ${file.name} » n'est pas un fichier PDF.`);
        continue;
      }
      if (file.size > MAX_PDF_SIZE_BYTES) {
        rejectedMessages.push(
          `« ${file.name} » dépasse la limite maximale de 15 Mo (${formatFileSize(
            file.size
          )}).`
        );
        continue;
      }
      validPdfs.push(file);
    }

    if (rejectedMessages.length > 0 && validPdfs.length === 0) {
      showToast("error", rejectedMessages[0]);
      return;
    }

    setUploading(true);
    let uploadedCount = 0;
    const newlyCreated: DocFile[] = [];

    try {
      for (let idx = 0; idx < validPdfs.length; idx++) {
        const file = validPdfs[idx];
        setUploadStatus(
          `Importation ${idx + 1}/${validPdfs.length} : ${file.name}…`
        );

        const folderPrefix = currentFolderId ?? "racine";
        const uniqueSuffix = `${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 8)}`;
        const storagePath = `${folderPrefix}/${uniqueSuffix}-${sanitizeStorageFilename(
          file.name
        )}`;

        const { error: storageErr } = await supabase.storage
          .from(DOC_BUCKET)
          .upload(storagePath, file, {
            contentType: "application/pdf",
            cacheControl: "3600",
            upsert: false,
          });

        if (storageErr) {
          rejectedMessages.push(`${file.name} : ${storageErr.message}`);
          continue;
        }

        const { data: insertedFile, error: dbErr } = await supabase
          .from("doc_files")
          .insert({
            name: file.name,
            folder_id: currentFolderId,
            storage_path: storagePath,
            file_size: file.size,
            uploaded_by: user?.id ?? null,
          })
          .select("*")
          .single();

        if (dbErr) {
          // Nettoie le fichier Storage en cas d'erreur d'insertion DB
          await supabase.storage.from(DOC_BUCKET).remove([storagePath]);
          rejectedMessages.push(`${file.name} : ${dbErr.message}`);
          continue;
        }

        if (insertedFile) {
          newlyCreated.push(insertedFile as DocFile);
        }
        uploadedCount += 1;
      }

      if (newlyCreated.length > 0) {
        setFiles((prev) => [...newlyCreated, ...prev]);
      }

      if (uploadedCount > 0 && rejectedMessages.length === 0) {
        showToast(
          "success",
          `${uploadedCount} document${uploadedCount > 1 ? "s" : ""} PDF importé${
            uploadedCount > 1 ? "s" : ""
          } avec succès.`
        );
      } else if (uploadedCount > 0 && rejectedMessages.length > 0) {
        showToast(
          "error",
          `${uploadedCount} PDF importé(s), mais erreur sur certains fichiers : ${rejectedMessages[0]}`
        );
      } else if (rejectedMessages.length > 0) {
        showToast("error", rejectedMessages[0]);
      }
    } finally {
      setUploading(false);
      setUploadStatus(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  // ADMIN : Renommer un dossier ou un PDF
  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageDocs || !renameTarget) return;

    const cleanName = renameValue.trim();
    if (!cleanName) return;

    const supabase = createClient();
    if (!supabase) return;

    setRenaming(true);
    try {
      if (renameTarget.kind === "folder") {
        const { error } = await supabase
          .from("doc_folders")
          .update({ name: cleanName })
          .eq("id", renameTarget.item.id);

        if (error) {
          showToast("error", `Erreur lors du renommage : ${error.message}`);
          return;
        }

        setFolders((prev) =>
          prev.map((f) =>
            f.id === renameTarget.item.id ? { ...f, name: cleanName } : f
          )
        );
        showToast("success", `Dossier renommé en « ${cleanName} ».`);
      } else {
        const finalName = cleanName.toLowerCase().endsWith(".pdf")
          ? cleanName
          : `${cleanName}.pdf`;

        const { error } = await supabase
          .from("doc_files")
          .update({ name: finalName })
          .eq("id", renameTarget.item.id);

        if (error) {
          showToast("error", `Erreur lors du renommage : ${error.message}`);
          return;
        }

        setFiles((prev) =>
          prev.map((f) =>
            f.id === renameTarget.item.id ? { ...f, name: finalName } : f
          )
        );
        showToast("success", `Document renommé en « ${finalName} ».`);
      }

      setRenameTarget(null);
      setRenameValue("");
    } finally {
      setRenaming(false);
    }
  };

  // ADMIN : Supprimer un dossier (avec cascade Storage + DB) ou un PDF
  const handleConfirmDelete = async () => {
    if (!canManageDocs || !deleteTarget) return;
    const supabase = createClient();
    if (!supabase) return;

    setDeleting(true);
    try {
      if (deleteTarget.kind === "folder") {
        const { subfolderIds, descendantFiles } = getFolderDescendants(
          deleteTarget.item.id
        );

        // Supprime d'abord les PDF stockés dans le bucket privé
        const storagePaths = descendantFiles
          .map((f) => f.storage_path)
          .filter(Boolean);
        if (storagePaths.length > 0) {
          await supabase.storage.from(DOC_BUCKET).remove(storagePaths);
        }

        const { error } = await supabase
          .from("doc_folders")
          .delete()
          .eq("id", deleteTarget.item.id);

        if (error) {
          showToast("error", `Impossible de supprimer le dossier : ${error.message}`);
          return;
        }

        const removedFolderIds = new Set([deleteTarget.item.id, ...subfolderIds]);
        const removedFileIds = new Set(descendantFiles.map((f) => f.id));

        setFolders((prev) => prev.filter((f) => !removedFolderIds.has(f.id)));
        setFiles((prev) => prev.filter((f) => !removedFileIds.has(f.id)));
        showToast(
          "success",
          `Dossier « ${deleteTarget.item.name} » supprimé.`
        );
      } else {
        const { error: dbErr } = await supabase
          .from("doc_files")
          .delete()
          .eq("id", deleteTarget.item.id);

        if (dbErr) {
          showToast(
            "error",
            `Impossible de supprimer le fichier : ${dbErr.message}`
          );
          return;
        }

        if (deleteTarget.item.storage_path) {
          await supabase.storage
            .from(DOC_BUCKET)
            .remove([deleteTarget.item.storage_path]);
        }

        setFiles((prev) => prev.filter((f) => f.id !== deleteTarget.item.id));
        if (previewFile?.id === deleteTarget.item.id) {
          setPreviewFile(null);
          setPreviewSignedUrl(null);
        }
        showToast(
          "success",
          `Document « ${deleteTarget.item.name} » supprimé.`
        );
      }

      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  // Drag & Drop handlers sur tout l'explorateur (Admin uniquement)
  const handleDragOver = (e: React.DragEvent) => {
    if (!canManageDocs) return;
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingOver) setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!canManageDocs) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!canManageDocs) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  };

  const deleteFolderStats = useMemo(() => {
    if (!deleteTarget || deleteTarget.kind !== "folder") return null;
    const { subfolderIds, descendantFiles } = getFolderDescendants(
      deleteTarget.item.id
    );
    return {
      subfolders: subfolderIds.length,
      files: descendantFiles.length,
    };
  }, [deleteTarget, getFolderDescendants]);

  return (
    <div className="space-y-5">
      {/* Toast notification */}
      {toast && (
        <div
          role={toast.type === "success" ? "status" : "alert"}
          className={cn(
            "fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-soft backdrop-blur-md",
            toast.type === "success"
              ? "border-emerald-200 bg-emerald-50/95 text-emerald-800"
              : "border-red-200 bg-red-50/95 text-red-700"
          )}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Input fichier PDF masqué (Admin uniquement) */}
      {canManageDocs && (
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleUploadFiles(e.target.files);
            }
          }}
        />
      )}

      {/* En-tête Explorateur de Documentation */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-soft">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-sm">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-bold tracking-tight text-[#0B1E36]">
                  Documentation UNIVEReSANTE VR
                </h1>
                <span className="rounded-full bg-[#EEF9FE] px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                  {folders.length} dossier{folders.length > 1 ? "s" : ""} ·{" "}
                  {files.length} PDF
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                Consultez, prévisualisez et téléchargez les guides pédagogiques,
                procédures VR et référentiels PDF organisés par dossiers.
              </p>
            </div>
          </div>

          {/* Actions Admin uniquement */}
          {canManageDocs && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setNewFolderName("");
                  setCreateFolderOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/60"
              >
                <FolderPlus className="h-4 w-4 text-[#00A3E0]" />
                Nouveau dossier
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-60"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Importer un PDF
              </button>
            </div>
          )}
        </div>

        {/* Barre Explorateur : Bouton Retour + Fil d'Ariane + Recherche + Vue Grille/Liste */}
        <div className="mt-5 flex flex-col gap-3 border-t border-[#E2E8F0] pt-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Bouton Retour + Fil d'Ariane cliquable */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              disabled={!currentFolder}
              onClick={handleGoBack}
              title="Revenir au dossier parent"
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition",
                currentFolder
                  ? "border-[#CBD5E1] bg-white text-[#0B1E36] hover:border-[#00A3E0] hover:bg-[#EEF9FE]/60"
                  : "cursor-not-allowed border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8]"
              )}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Retour
            </button>

            <nav
              aria-label="Fil d'Ariane Documentation"
              className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setCurrentFolderId(null);
                  setSearchQuery("");
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold transition",
                  !currentFolderId && !isSearching
                    ? "bg-[#0B1E36] text-white"
                    : "text-[#475569] hover:bg-white hover:text-[#0B1E36]"
                )}
              >
                <Home className="h-3.5 w-3.5" />
                Documentation
              </button>

              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={crumb.id}>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentFolderId(crumb.id);
                        setSearchQuery("");
                      }}
                      className={cn(
                        "max-w-[180px] truncate rounded-md px-2 py-1 font-semibold transition",
                        isLast && !isSearching
                          ? "bg-[#00A3E0]/15 text-[#0369A1] ring-1 ring-[#00A3E0]/30"
                          : "text-[#475569] hover:bg-white hover:text-[#0B1E36]"
                      )}
                      title={crumb.name}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          {/* Recherche rapide + Bascule Grille / Liste */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative flex-1 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un dossier ou un PDF…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-1.5 pl-9 pr-8 text-xs sm:text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Effacer la recherche"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#94A3B8] hover:text-[#0B1E36]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div
              className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
              role="group"
              aria-label="Mode d'affichage"
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                title="Affichage en grille"
                className={cn(
                  "rounded-lg p-1.5 transition",
                  viewMode === "grid"
                    ? "bg-[#0B1E36] text-white shadow-sm"
                    : "text-[#64748B] hover:text-[#0B1E36]"
                )}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                title="Affichage en liste détaillée"
                className={cn(
                  "rounded-lg p-1.5 transition",
                  viewMode === "list"
                    ? "bg-[#0B1E36] text-white shadow-sm"
                    : "text-[#64748B] hover:text-[#0B1E36]"
                )}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {fetchErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50/90 p-4 text-xs text-red-900 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>Erreur Supabase lors du chargement de la Documentation</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchTree()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
            >
              <RefreshCw className="h-3 w-3" />
              Réessayer
            </button>
          </div>

          <div className="space-y-2">
            {fetchErrors.map((err, idx) => (
              <div
                key={`${err.table}-${idx}`}
                className="rounded-xl border border-red-200/80 bg-white/90 p-3 font-mono text-[11px] text-[#0B1E36] space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-red-100 px-1.5 py-0.5 font-bold text-red-700">
                    code: {err.code}
                  </span>
                  <span className="font-semibold text-[#0B1E36]">
                    {err.table}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-red-800">
                  message: {err.message}
                </p>
                {err.details && (
                  <p className="text-[#475569]">details: {err.details}</p>
                )}
                {err.hint && (
                  <p className="text-[#0369A1]">hint: {err.hint}</p>
                )}
              </div>
            ))}
          </div>

          <p className="text-[11px] text-red-800/90">
            Session actuelle :{" "}
            <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">
              {user?.email ?? "non connecté"}
            </code>{" "}
            · Rôle actif :{" "}
            <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">
              {role}
            </code>{" "}
            — Si le code est <code className="font-mono font-bold">PGRST205</code>{" "}
            (cache schéma PostgREST) ou{" "}
            <code className="font-mono font-bold">42501</code> (droits GRANT/RLS),
            ré-exécutez{" "}
            <code className="font-mono">
              supabase/migrations/014_documentation_folders_and_pdfs.sql
            </code>{" "}
            incluant <code className="font-mono">NOTIFY pgrst, &apos;reload schema&apos;;</code>.
          </p>
        </div>
      )}

      {/* Zone de Glisser-Déposer PDF (Admin uniquement, active à chaque niveau) */}
      {canManageDocs && fetchErrors.length === 0 && (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !uploading && fileInputRef.current?.click()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-5 py-5 text-center transition-all sm:flex-row sm:justify-between sm:text-left",
            isDraggingOver
              ? "border-[#00A3E0] bg-[#EEF9FE] shadow-[0_0_24px_rgba(0,163,224,0.2)]"
              : "border-[#CBD5E1] bg-white hover:border-[#00A3E0]/70 hover:bg-[#F8FAFC]"
          )}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF9FE] text-[#00A3E0]">
              {uploading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Upload className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-xs sm:text-sm font-semibold text-[#0B1E36]">
                {uploading && uploadStatus
                  ? uploadStatus
                  : `Glissez-déposez vos fichiers PDF ici pour les ajouter dans « ${
                      currentFolder ? currentFolder.name : "Documentation"
                    } »`}
              </p>
              <p className="text-[11px] text-[#64748B]">
                Format <code className="font-mono">.pdf</code> uniquement · 15 Mo
                max par fichier · Stockage privé sécurisé
              </p>
            </div>
          </div>

          <span className="shrink-0 rounded-lg border border-[#00A3E0]/35 bg-[#EEF9FE] px-3 py-1.5 text-xs font-semibold text-[#0369A1]">
            Parcourir les PDF
          </span>
        </div>
      )}

      {/* Contenu principal de l'Explorateur (supporte aussi le drop direct pour l'Admin) */}
      <section
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "min-h-[340px] rounded-2xl border bg-white p-5 shadow-card transition-all",
          isDraggingOver && canManageDocs
            ? "border-[#00A3E0] ring-2 ring-[#00A3E0]/25"
            : "border-[#E2E8F0]"
        )}
      >
        {isSearching && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-[#00A3E0]/25 bg-[#EEF9FE]/60 px-3.5 py-2 text-xs text-[#0369A1]">
            <span>
              Résultats de recherche dans toute l&apos;arborescence pour{" "}
              <strong>« {searchQuery.trim()} »</strong> :{" "}
              {visibleFolders.length} dossier
              {visibleFolders.length > 1 ? "s" : ""}, {visibleFiles.length} PDF
            </span>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="font-semibold underline underline-offset-2 hover:text-[#0B1E36]"
            >
              Réinitialiser
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#00A3E0]" />
            <p className="mt-2.5 text-sm text-[#64748B]">
              Chargement de l&apos;arborescence documentaire…
            </p>
          </div>
        ) : visibleFolders.length === 0 && visibleFiles.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC]/70 px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF9FE] text-[#00A3E0]">
              <FolderOpen className="h-6 w-6" />
            </div>
            <h2 className="mt-3 font-display text-base font-bold text-[#0B1E36]">
              {isSearching
                ? "Aucun dossier ni PDF trouvé"
                : currentFolder
                ? `Le dossier « ${currentFolder.name} » est vide`
                : "Aucun document dans la Documentation"}
            </h2>
            <p className="mt-1 max-w-md text-xs text-[#64748B]">
              {isSearching
                ? "Essayez un autre mot-clé ou effacez la recherche pour parcourir les dossiers."
                : canManageDocs
                ? "Créez un sous-dossier ou glissez-déposez un ou plusieurs fichiers PDF ci-dessus pour alimenter ce dossier."
                : "Les guides et documents PDF ajoutés par les éditeurs et administrateurs apparaîtront ici."}
            </p>
          </div>
        ) : viewMode === "grid" ? (
          /* ===================== VUE GRILLE (Icônes PC) ===================== */
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
            {/* Dossiers en premier */}
            {visibleFolders.map((folder) => {
              const subCount = folderCounts.subFolders.get(folder.id) ?? 0;
              const pdfCount = folderCounts.pdfCount.get(folder.id) ?? 0;
              const menuKey = `folder-${folder.id}`;
              const menuOpen = openMenuKey === menuKey;

              return (
                <div
                  key={folder.id}
                  onClick={() => {
                    setCurrentFolderId(folder.id);
                    setSearchQuery("");
                  }}
                  onDoubleClick={() => {
                    setCurrentFolderId(folder.id);
                    setSearchQuery("");
                  }}
                  className="group relative flex cursor-pointer flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-4 transition-all hover:border-[#00A3E0]/55 hover:bg-white hover:shadow-soft"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF9FE] text-[#00A3E0] ring-1 ring-[#00A3E0]/20 transition group-hover:bg-[#00A3E0] group-hover:text-white">
                      <Folder className="h-5 w-5" />
                    </div>

                    {canManageDocs && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuKey(menuOpen ? null : menuKey);
                          }}
                          aria-label={`Actions pour le dossier ${folder.name}`}
                          className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#E2E8F0]/70 hover:text-[#0B1E36]"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {menuOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-8 z-30 w-40 rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-xl"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuKey(null);
                                setRenameTarget({ kind: "folder", item: folder });
                                setRenameValue(folder.name);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[#0B1E36] hover:bg-[#F8FAFC]"
                            >
                              <Pencil className="h-3.5 w-3.5 text-[#00A3E0]" />
                              Renommer
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuKey(null);
                                setDeleteTarget({ kind: "folder", item: folder });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Supprimer
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-3.5">
                    <h3
                      className="truncate font-display text-sm font-bold text-[#0B1E36] group-hover:text-[#00A3E0]"
                      title={folder.name}
                    >
                      {folder.name}
                    </h3>
                    {isSearching && (
                      <p className="mt-0.5 truncate text-[10px] text-[#0369A1]">
                        {getFolderPathLabel(folder.parent_id)}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      {subCount > 0 || pdfCount > 0
                        ? `${
                            subCount > 0
                              ? `${subCount} dossier${subCount > 1 ? "s" : ""}`
                              : ""
                          }${subCount > 0 && pdfCount > 0 ? " · " : ""}${
                            pdfCount > 0 ? `${pdfCount} PDF` : ""
                          }`
                        : "Dossier vide"}
                    </p>
                  </div>
                </div>
              );
            })}

            {/* Fichiers PDF */}
            {visibleFiles.map((file) => {
              const menuKey = `file-${file.id}`;
              const menuOpen = openMenuKey === menuKey;
              const isDownloading = downloadingFileId === file.id;

              return (
                <div
                  key={file.id}
                  onClick={() => void handlePreviewPdf(file)}
                  onDoubleClick={() => void handlePreviewPdf(file)}
                  className="group relative flex cursor-pointer flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-4 transition-all hover:border-[#00A3E0]/55 hover:shadow-soft"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/20 transition group-hover:bg-[#8B0E3E] group-hover:text-white">
                          <FileText className="h-5 w-5" />
                        </div>
                        <span className="rounded-md bg-[#FDF2F6] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8B0E3E]">
                          PDF
                        </span>
                      </div>

                      {canManageDocs && (
                        <div className="relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuKey(menuOpen ? null : menuKey);
                            }}
                            aria-label={`Actions pour le document ${file.name}`}
                            className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0B1E36]"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {menuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-8 z-30 w-40 rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-xl"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  setRenameTarget({ kind: "file", item: file });
                                  setRenameValue(file.name);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[#0B1E36] hover:bg-[#F8FAFC]"
                              >
                                <Pencil className="h-3.5 w-3.5 text-[#00A3E0]" />
                                Renommer
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  setDeleteTarget({ kind: "file", item: file });
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Supprimer
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <h3
                      className="mt-3 line-clamp-2 font-display text-sm font-bold leading-snug text-[#0B1E36] group-hover:text-[#00A3E0]"
                      title={file.name}
                    >
                      {file.name}
                    </h3>

                    {isSearching && (
                      <p className="mt-1 truncate text-[10px] text-[#0369A1]">
                        {getFolderPathLabel(file.folder_id)}
                      </p>
                    )}

                    <p className="mt-1 text-[11px] text-[#64748B]">
                      {formatFileSize(file.file_size)} ·{" "}
                      {formatDateFr(file.created_at)}
                    </p>
                  </div>

                  {/* Actions Lecture / Téléchargement (tous les utilisateurs) */}
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handlePreviewPdf(file);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] hover:text-[#00A3E0]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Aperçu
                    </button>

                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDownloadPdf(file);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE] hover:text-[#0369A1] disabled:opacity-50"
                    >
                      {isDownloading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00A3E0]" />
                      ) : (
                        <Download className="h-3.5 w-3.5 text-[#00A3E0]" />
                      )}
                      Télécharger
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* ===================== VUE LISTE DÉTAILLÉE (PC) ===================== */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <th className="py-2.5 pl-2 pr-3">Nom</th>
                  <th className="hidden py-2.5 px-3 sm:table-cell">Type / Contenu</th>
                  <th className="hidden py-2.5 px-3 md:table-cell">Taille</th>
                  <th className="hidden py-2.5 px-3 lg:table-cell">Ajouté le</th>
                  <th className="py-2.5 pl-3 pr-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {visibleFolders.map((folder) => {
                  const subCount = folderCounts.subFolders.get(folder.id) ?? 0;
                  const pdfCount = folderCounts.pdfCount.get(folder.id) ?? 0;

                  return (
                    <tr
                      key={folder.id}
                      onClick={() => {
                        setCurrentFolderId(folder.id);
                        setSearchQuery("");
                      }}
                      className="cursor-pointer transition hover:bg-[#F8FAFC]"
                    >
                      <td className="py-3 pl-2 pr-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF9FE] text-[#00A3E0]">
                            <Folder className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#0B1E36]">
                              {folder.name}
                            </p>
                            {isSearching && (
                              <p className="truncate text-[10px] text-[#0369A1]">
                                {getFolderPathLabel(folder.parent_id)}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="hidden py-3 px-3 text-[#64748B] sm:table-cell">
                        Dossier ({subCount} sous-dossier
                        {subCount > 1 ? "s" : ""}, {pdfCount} PDF)
                      </td>
                      <td className="hidden py-3 px-3 text-[#94A3B8] md:table-cell">
                        —
                      </td>
                      <td className="hidden py-3 px-3 text-[#64748B] lg:table-cell">
                        {formatDateFr(folder.created_at)}
                      </td>
                      <td
                        className="py-3 pl-3 pr-2 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canManageDocs && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Renommer ce dossier"
                              onClick={() => {
                                setRenameTarget({ kind: "folder", item: folder });
                                setRenameValue(folder.name);
                              }}
                              className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#EEF9FE] hover:text-[#0369A1]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Supprimer ce dossier"
                              onClick={() =>
                                setDeleteTarget({ kind: "folder", item: folder })
                              }
                              className="rounded-lg p-1.5 text-[#64748B] hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {visibleFiles.map((file) => {
                  const isDownloading = downloadingFileId === file.id;

                  return (
                    <tr
                      key={file.id}
                      onClick={() => void handlePreviewPdf(file)}
                      className="cursor-pointer transition hover:bg-[#F8FAFC]"
                    >
                      <td className="py-3 pl-2 pr-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FDF2F6] text-[#8B0E3E]">
                            <FileText className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#0B1E36]">
                              {file.name}
                            </p>
                            {isSearching && (
                              <p className="truncate text-[10px] text-[#0369A1]">
                                {getFolderPathLabel(file.folder_id)}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="hidden py-3 px-3 text-[#64748B] sm:table-cell">
                        Document PDF
                      </td>
                      <td className="hidden py-3 px-3 font-mono text-[#475569] md:table-cell">
                        {formatFileSize(file.file_size)}
                      </td>
                      <td className="hidden py-3 px-3 text-[#64748B] lg:table-cell">
                        {formatDateFr(file.created_at)}
                      </td>
                      <td
                        className="py-3 pl-3 pr-2 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Prévisualiser le PDF"
                            onClick={() => void handlePreviewPdf(file)}
                            className="rounded-lg p-1.5 text-[#0369A1] hover:bg-[#EEF9FE]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            title="Télécharger le PDF"
                            onClick={() => void handleDownloadPdf(file)}
                            className="rounded-lg p-1.5 text-[#0B1E36] hover:bg-[#EEF9FE] hover:text-[#0369A1] disabled:opacity-50"
                          >
                            {isDownloading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {canManageDocs && (
                            <>
                              <button
                                type="button"
                                title="Renommer ce PDF"
                                onClick={() => {
                                  setRenameTarget({ kind: "file", item: file });
                                  setRenameValue(file.name);
                                }}
                                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#EEF9FE] hover:text-[#0369A1]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Supprimer ce PDF"
                                onClick={() =>
                                  setDeleteTarget({ kind: "file", item: file })
                                }
                                className="rounded-lg p-1.5 text-[#64748B] hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Visionneuse PDF intégrée (tous les utilisateurs authentifiés) */}
      <PdfPreviewModal
        file={previewFile}
        signedUrl={previewSignedUrl}
        loading={loadingPreview}
        onClose={() => {
          setPreviewFile(null);
          setPreviewSignedUrl(null);
        }}
        onDownload={handleDownloadPdf}
      />

      {/* Modal Nouveau dossier (Admin uniquement) */}
      {canManageDocs && createFolderOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Créer un nouveau dossier"
        >
          <div
            onClick={() => !creatingFolder && setCreateFolderOpen(false)}
            className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleCreateFolder}
            className="relative z-10 w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF9FE] text-[#00A3E0]">
                <FolderPlus className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1E36]">
                  Nouveau dossier
                </h3>
                <p className="text-xs text-[#64748B]">
                  Emplacement :{" "}
                  <strong>
                    {currentFolder ? currentFolder.name : "Documentation (Racine)"}
                  </strong>
                </p>
              </div>
            </div>

            <div className="mt-4">
              <label
                htmlFor="newDocFolderName"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Nom du dossier
              </label>
              <input
                id="newDocFolderName"
                type="text"
                required
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Ex. Guides VR, Procédures ECOS, Référentiels R2C…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={creatingFolder}
                onClick={() => setCreateFolderOpen(false)}
                className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={creatingFolder || !newFolderName.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:shadow-glow disabled:opacity-60"
              >
                {creatingFolder && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Créer le dossier
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Renommer (Admin uniquement) */}
      {canManageDocs && renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Renommer l'élément"
        >
          <div
            onClick={() => !renaming && setRenameTarget(null)}
            className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleConfirmRename}
            className="relative z-10 w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF9FE] text-[#00A3E0]">
                <Pencil className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1E36]">
                  Renommer{" "}
                  {renameTarget.kind === "folder" ? "le dossier" : "le PDF"}
                </h3>
                <p className="text-xs text-[#64748B]">
                  Nom actuel : {renameTarget.item.name}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <label
                htmlFor="renameDocInput"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Nouveau nom
              </label>
              <input
                id="renameDocInput"
                type="text"
                required
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={renaming}
                onClick={() => setRenameTarget(null)}
                className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={renaming || !renameValue.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1E36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122B4A] disabled:opacity-60"
              >
                {renaming && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Confirmation Suppression (Admin uniquement) */}
      {canManageDocs && deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmer la suppression"
        >
          <div
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDF2F6] text-[#8B0E3E]">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1E36]">
                  Supprimer{" "}
                  {deleteTarget.kind === "folder" ? "ce dossier" : "ce PDF"} ?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Vous allez supprimer définitivement{" "}
                  <strong className="font-semibold text-[#0B1E36]">
                    « {deleteTarget.item.name} »
                  </strong>
                  .
                  {deleteFolderStats &&
                    (deleteFolderStats.subfolders > 0 ||
                      deleteFolderStats.files > 0) && (
                      <>
                        {" "}
                        Cette action supprimera également{" "}
                        <strong className="font-semibold text-[#8B0E3E]">
                          {deleteFolderStats.subfolders} sous-dossier
                          {deleteFolderStats.subfolders > 1 ? "s" : ""} et{" "}
                          {deleteFolderStats.files} document
                          {deleteFolderStats.files > 1 ? "s" : ""} PDF
                        </strong>{" "}
                        contenus à l&apos;intérieur.
                      </>
                    )}
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
