import {
  FileSearch,
  FolderHeart,
  Glasses,
  Settings,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  id: string;
  label: string;
  shortDescription: string;
  href: string;
  icon: LucideIcon;
  accent: "cyan" | "indigo";
}

export const MAIN_NAV_ITEMS: NavItem[] = [
  {
    id: "ecos",
    label: "Base ECOS & Analyse",
    shortDescription: "Importation IA et recherche de sujets ECOS",
    href: "/ecos",
    icon: FileSearch,
    accent: "cyan",
  },
  {
    id: "vr-production",
    label: "Référentiel & Production VR",
    shortDescription: "Suivi des scénarios VR à partir des SDD",
    href: "/vr-production",
    icon: Glasses,
    accent: "indigo",
  },
  {
    id: "prompts",
    label: "Promptothèque IA",
    shortDescription: "Bibliothèque et test de prompts pédagogiques",
    href: "/prompts",
    icon: Sparkles,
    accent: "cyan",
  },
  {
    id: "mediatheque",
    label: "Médiathèque Clinique",
    shortDescription: "Explorateur de dossiers d'examens médicaux",
    href: "/mediatheque",
    icon: FolderHeart,
    accent: "indigo",
  },
];

export const SETTINGS_NAV_ITEM: NavItem = {
  id: "parametres",
  label: "Paramètres",
  shortDescription: "Clé API Google Gemini, compte & configuration",
  href: "/parametres",
  icon: Settings,
  accent: "cyan",
};

export function findNavItemByPath(pathname: string): NavItem {
  const all = [...MAIN_NAV_ITEMS, SETTINGS_NAV_ITEM];
  return (
    all.find(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
    ) ?? MAIN_NAV_ITEMS[0]
  );
}
