"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FileUp,
  Folder,
  FolderOpen,
  KeyRound,
  Presentation,
  Save,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { useGeminiSettings } from "@/lib/gemini/settings";
import { GROQ_CONSOLE_KEYS_URL } from "@/lib/ai/provider";
import {
  detectSupportedFileType,
  MAX_RECOMMENDED_FILE_SIZE_BYTES,
  MAX_RECOMMENDED_FILE_SIZE_MB,
} from "@/lib/ecos/document-extractor";
import { ECOS_GEMINI_PRIMARY_MODEL } from "@/lib/ecos/gemini-analyzer";
import {
  ECOS_CASE_FOLDERS,
  type EcosCaseFolder,
} from "@/types/database";
import { ECOS_FOLDER_META } from "@/lib/ecos/types";
import { cn } from "@/lib/utils";

interface EcosUploadDropzoneProps {
  disabled: boolean;
  selectedFolder: EcosCaseFolder | "";
  onSelectFolder: (folder: EcosCaseFolder) => void;
  onSelectFile: (file: File) => void;
  onAnalyzeRawText: (rawText: string) => void;
  onLoadDemo: () => void;
}

export function EcosUploadDropzone({
  disabled,
  selectedFolder,
  onSelectFolder,
  onSelectFile,
  onAnalyzeRawText,
  onLoadDemo,
}: EcosUploadDropzoneProps) {
  const { isConfigured, hydrated, saveSettings } = useGeminiSettings();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [inputMode, setInputMode] = useState<"file" | "paste">("file");
  const [rawText, setRawText] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  // Saisie rapide de la clé Gemini si absente des Paramètres
  const [inlineKey, setInlineKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keySavedToast, setKeySavedToast] = useState(false);

  const handleSaveInlineKey = () => {
    const trimmed = inlineKey.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("gsk_")) {
      saveSettings({ groqApiKey: trimmed, provider: "groq" });
    } else {
      saveSettings({ apiKey: trimmed });
    }
    setInlineKey("");
    setKeySavedToast(true);
    window.setTimeout(() => setKeySavedToast(false), 3000);
  };

  const validateAndEmitFile = (file: File) => {
    setLocalError(null);
    if (!selectedFolder) {
      setLocalError(
        "Veuillez d'abord sélectionner un sous-dossier de classement (ECOS facultaire, ECOS TACFA, ECOS CCA ou ECOS IA) avant d'importer votre sujet."
      );
      return;
    }
    const type = detectSupportedFileType(file.name);
    if (!type) {
      setLocalError(
        "Format non pris en charge. Déposez un fichier PDF (.pdf), Word (.docx) ou PowerPoint (.pptx)."
      );
      return;
    }
    if (file.size > MAX_RECOMMENDED_FILE_SIZE_BYTES) {
      setLocalError(
        `Ce fichier dépasse la taille maximale recommandée (${MAX_RECOMMENDED_FILE_SIZE_MB} Mo) pour une lecture fluide dans le navigateur.`
      );
      return;
    }
    onSelectFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      validateAndEmitFile(dropped);
    }
  };

  return (
    <section className="no-print space-y-4">
      {/* Encart clé API Gemini si non configurée */}
      {hydrated && !isConfigured && (
        <div className="rounded-2xl border border-[#8B0E3E]/25 bg-gradient-to-r from-[#FDF2F6]/70 via-white to-[#EEF9FE]/70 p-4 sm:p-5 shadow-card">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-sm">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-[#0B1E36]">
                  Clé API IA requise (Groq ou Google Gemini)
                </h3>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Saisissez une clé gratuite{" "}
                  <a
                    href={GROQ_CONSOLE_KEYS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold text-[#00A3E0] hover:text-[#0284C7] hover:underline"
                  >
                    Groq (recommandé)
                    <ExternalLink className="h-3 w-3" />
                  </a>{" "}
                  ou{" "}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold text-[#00A3E0] hover:text-[#0284C7] hover:underline"
                  >
                    Google AI Studio
                    <ExternalLink className="h-3 w-3" />
                  </a>{" "}
                  (stockée 100 % localement) ou gérez vos clés dans{" "}
                  <Link
                    href="/parametres"
                    className="font-semibold text-[#8B0E3E] hover:underline"
                  >
                    Paramètres
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <input
                type={showKey ? "text" : "password"}
                value={inlineKey}
                onChange={(e) => setInlineKey(e.target.value)}
                placeholder="Collez une clé Groq (gsk_...) ou Google Gemini (AIzaSy...)"
                className="w-full rounded-xl border border-[#CBD5E1] bg-white py-2 pl-3.5 pr-10 font-mono text-xs text-[#0B1E36] placeholder:font-sans placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? "Masquer la clé" : "Afficher la clé"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1E36]"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            <button
              type="button"
              disabled={!inlineKey.trim()}
              onClick={handleSaveInlineKey}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Enregistrer localement
            </button>
          </div>
        </div>
      )}

      {keySavedToast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          Clé API Google Gemini enregistrée localement. Vous pouvez lancer
          l&apos;analyse !
        </div>
      )}

      {/* Carte principale d'importation */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-soft">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00A3E0]/25 bg-[#EEF9FE] px-3 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                <Sparkles className="h-3.5 w-3.5 text-[#00A3E0]" />
                Importation IA · {ECOS_GEMINI_PRIMARY_MODEL}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F8FAFC] px-2.5 py-0.5 text-[11px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0]">
                <ShieldCheck className="h-3 w-3 text-emerald-500" />
                Extraction 100 % navigateur (zéro fichier envoyé sur serveur)
              </span>
            </div>
            <h2 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#0B1E36]">
              Analyser un sujet ECOS (.pdf, .docx, .pptx)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1">
              <button
                type="button"
                onClick={() => setInputMode("file")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  inputMode === "file"
                    ? "bg-white text-[#0B1E36] shadow-card"
                    : "text-[#64748B] hover:text-[#0B1E36]"
                )}
              >
                <FileUp className="h-3.5 w-3.5 text-[#00A3E0]" />
                Fichier
              </button>
              <button
                type="button"
                onClick={() => setInputMode("paste")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  inputMode === "paste"
                    ? "bg-white text-[#0B1E36] shadow-card"
                    : "text-[#64748B] hover:text-[#0B1E36]"
                )}
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-[#8B0E3E]" />
                Texte brut
              </button>
            </div>

            <button
              type="button"
              disabled={disabled}
              onClick={onLoadDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#8B0E3E]" />
              Exemple ECOS
            </button>
          </div>
        </div>

        {/* Sélecteur obligatoire du sous-dossier de destination avant import */}
        <div
          className={cn(
            "mt-4 rounded-xl border p-3.5 transition",
            selectedFolder
              ? "border-[#E2E8F0] bg-[#F8FAFC]/90"
              : "border-amber-300/80 bg-amber-50/40"
          )}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <FolderOpen
                className={cn(
                  "h-4 w-4 shrink-0",
                  selectedFolder ? "text-[#00A3E0]" : "text-amber-600"
                )}
              />
              <span className="text-xs font-bold text-[#0B1E36]">
                Dossier de classement cible{" "}
                <span className="text-[#8B0E3E]">*</span>
              </span>
              {!selectedFolder && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  Obligatoire avant import
                </span>
              )}
            </div>
            <span className="text-[11px] text-[#64748B]">
              Choisissez le dossier dans lequel classer les stations importées
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ECOS_CASE_FOLDERS.map((folder) => {
              const isSelected = selectedFolder === folder;
              const meta = ECOS_FOLDER_META[folder];
              const isAi = folder === "ECOS IA";
              return (
                <button
                  key={folder}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onSelectFolder(folder);
                    if (localError?.includes("sous-dossier")) {
                      setLocalError(null);
                    }
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition disabled:opacity-50",
                    isSelected
                      ? meta.activeTabCls
                      : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#00A3E0]/50 hover:text-[#0B1E36]"
                  )}
                >
                  {isAi ? (
                    <Sparkles
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        isSelected ? "text-violet-600" : "text-violet-400"
                      )}
                    />
                  ) : (
                    <Folder
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        isSelected ? "text-[#00A3E0]" : "text-[#94A3B8]"
                      )}
                    />
                  )}
                  <span className="truncate">{folder}</span>
                </button>
              );
            })}
          </div>
        </div>

        {localError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <span>{localError}</span>
          </div>
        )}

        {inputMode === "file" ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setDragActive(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragActive(false);
            }}
            onDrop={handleDrop}
            onClick={() => {
              if (disabled) return;
              if (!selectedFolder) {
                setLocalError(
                  "Veuillez d'abord sélectionner un sous-dossier de classement (ECOS facultaire, ECOS TACFA, ECOS CCA ou ECOS IA) avant d'importer votre sujet."
                );
                return;
              }
              fileInputRef.current?.click();
            }}
            className={cn(
              "mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all",
              dragActive
                ? "border-[#00A3E0] bg-[#EEF9FE]/70 ring-4 ring-[#00A3E0]/15"
                : "border-[#CBD5E1] bg-[#F8FAFC]/80 hover:border-[#00A3E0]/70 hover:bg-[#EEF9FE]/30",
              disabled && "pointer-events-none opacity-60"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) validateAndEmitFile(file);
                e.target.value = "";
              }}
            />

            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-glow">
              <UploadCloud className="h-7 w-7" />
            </div>

            <p className="mt-4 font-display text-base font-bold text-[#0B1E36]">
              Glissez-déposez votre sujet ECOS ici, ou cliquez pour parcourir
            </p>
            <p className="mt-1 max-w-lg text-xs text-[#64748B]">
              Le texte est extrait localement dans votre navigateur puis
              structuré en fiche ECOS R2C par Google Gemini Flash. Seul le JSON
              final est enregistré dans Supabase.
            </p>

            {/* Formats acceptés */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
                <FileText className="h-3.5 w-3.5" />
                PDF (.pdf)
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Word (.docx)
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                <Presentation className="h-3.5 w-3.5" />
                PowerPoint (.pptx)
              </span>
              <span className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#64748B]">
                Max recommandé : {MAX_RECOMMENDED_FILE_SIZE_MB} Mo
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            <textarea
              rows={6}
              disabled={disabled}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Collez ici l'énoncé brut d'un cas clinique, une vignette ECOS ou des notes pédagogiques à structurer avec Gemini…"
              className="w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[#64748B]">
                {rawText.trim().length} caractères saisis
              </span>
              <button
                type="button"
                disabled={disabled || rawText.trim().length < 30}
                onClick={() => {
                  if (!selectedFolder) {
                    setLocalError(
                      "Veuillez d'abord sélectionner un sous-dossier de classement (ECOS facultaire, ECOS TACFA, ECOS CCA ou ECOS IA) avant de lancer l'analyse."
                    );
                    return;
                  }
                  setLocalError(null);
                  onAnalyzeRawText(rawText);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                Analyser avec Gemini
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
