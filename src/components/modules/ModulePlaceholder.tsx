"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  KeyRound,
  Layers,
  type LucideIcon,
} from "lucide-react";
import { useGeminiSettings } from "@/lib/gemini/settings";

export interface ModuleFeaturePreview {
  title: string;
  description: string;
  badge: string;
}

export interface ModuleStatPreview {
  label: string;
  value: string;
  hint: string;
}

interface ModulePlaceholderProps {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: "cyan" | "indigo";
  tablesReady: string[];
  requiresGemini?: boolean;
  stats: ModuleStatPreview[];
  features: ModuleFeaturePreview[];
}

export function ModulePlaceholder({
  eyebrow,
  title,
  description,
  icon: Icon,
  accent,
  tablesReady,
  requiresGemini = false,
  stats,
  features,
}: ModulePlaceholderProps) {
  const { isConfigured: isGeminiConfigured, hydrated } = useGeminiSettings();

  const accentBadge =
    accent === "cyan"
      ? "bg-[#EEF9FE] text-[#0369A1] border-[#00A3E0]/25"
      : "bg-[#FDF2F6] text-[#8B0E3E] border-[#8B0E3E]/25";

  const accentIconBg =
    accent === "cyan"
      ? "from-[#00A3E0] to-[#0284C7]"
      : "from-[#0B1E36] to-[#8B0E3E]";

  return (
    <div className="space-y-6">
      {/* Carte d'introduction du module */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-soft">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full blur-3xl ${
            accent === "cyan" ? "bg-[#00A3E0]/12" : "bg-[#8B0E3E]/12"
          }`}
        />

        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${accentBadge}`}
              >
                <Clock className="h-3.5 w-3.5" />
                {eyebrow}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#475569]">
                <Database className="h-3.5 w-3.5 text-[#00A3E0]" />
                Schéma SQL Supabase prêt
              </span>
            </div>

            <div className="mt-4 flex items-start gap-4">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${accentIconBg} text-white shadow-sm`}
              >
                <Icon className="h-6 w-6" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B1E36]">
                  {title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  {description}
                </p>
              </div>
            </div>
          </div>

          {requiresGemini && hydrated && (
            <div className="shrink-0 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 lg:w-72">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1E36]">
                <KeyRound
                  className={`h-4 w-4 ${
                    isGeminiConfigured ? "text-emerald-600" : "text-[#8B0E3E]"
                  }`}
                />
                <span>Moteur IA Google Gemini</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
                {isGeminiConfigured
                  ? "Votre clé API Gemini est enregistrée localement. Ce module pourra l'exploiter dès son activation."
                  : "Enregistrez votre clé API Google AI Studio dans les Paramètres pour activer les analyses IA de ce module."}
              </p>
              <Link
                href="/parametres"
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#00A3E0] hover:text-[#0284C7]"
              >
                {isGeminiConfigured
                  ? "Gérer la configuration IA"
                  : "Configurer ma clé Gemini"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>

        {/* Tables SQL déjà prêtes */}
        <div className="relative z-10 mt-6 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-5">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
            <Layers className="h-3.5 w-3.5" />
            Tables Supabase provisionnées :
          </span>
          {tablesReady.map((table) => (
            <code
              key={table}
              className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs font-medium text-[#0B1E36]"
            >
              {table}
            </code>
          ))}
        </div>
      </section>

      {/* Indicateurs d'architecture */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card"
          >
            <p className="text-xs font-medium text-[#64748B]">{stat.label}</p>
            <p className="mt-2 font-display text-xl font-bold text-[#0B1E36]">
              {stat.value}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">{stat.hint}</p>
          </div>
        ))}
      </section>

      {/* Fonctionnalités prévues dans ce module */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-card">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1E36]">
              Périmètre fonctionnel du module
            </h3>
            <p className="text-xs text-[#64748B]">
              Socle prêt — les vues métier détaillées seront activées lors des
              prochaines itérations.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#475569] border border-[#E2E8F0]">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#00A3E0]" />
            Structure &amp; RLS validés
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {features.map((feature) => (
            <div
              key={feature.title}
              className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-4 transition hover:bg-white hover:shadow-card"
            >
              <span className="inline-block rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-[#8B0E3E] border border-[#E2E8F0]">
                {feature.badge}
              </span>
              <h4 className="mt-2.5 font-display text-sm font-semibold text-[#0B1E36]">
                {feature.title}
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
