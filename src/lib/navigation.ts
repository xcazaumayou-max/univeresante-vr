import {
  BookOpen,
  FileSearch,
  FolderHeart,
  Glasses,
  Home,
  Settings,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  id: string;
  label: string;
  shortLabel: string;
  shortDescription: string;
  href: string;
  icon: LucideIcon;
  accent: "cyan" | "bordeaux";
}

export const MAIN_NAV_ITEMS: NavItem[] = [
  {
    id: "accueil",
    label: "Accueil",
    shortLabel: "Accueil",
    shortDescription: "Cockpit interactif VR Simulation Hub",
    href: "/accueil",
    icon: Home,
    accent: "cyan",
  },
  {
    id: "vr-production",
    label: "Référentiel & Production VR",
    shortLabel: "Référentiel & VR",
    shortDescription: "Suivi des 356 SDD et pipeline de production VR",
    href: "/vr-production",
    icon: Glasses,
    accent: "cyan",
  },
  {
    id: "ecos",
    label: "Base ECOS & Analyse",
    shortLabel: "Base ECOS",
    shortDescription: "Importation IA et structuration de sujets ECOS",
    href: "/ecos",
    icon: FileSearch,
    accent: "cyan",
  },
  {
    id: "prompts",
    label: "Promptothèque IA",
    shortLabel: "Promptothèque",
    shortDescription: "Bibliothèque et testeur en direct Google Gemini",
    href: "/prompts",
    icon: Sparkles,
    accent: "bordeaux",
  },
  {
    id: "mediatheque",
    label: "Médiathèque Clinique",
    shortLabel: "Médiathèque",
    shortDescription: "Examens cliniques WebP et visionneuse plein écran",
    href: "/mediatheque",
    icon: FolderHeart,
    accent: "cyan",
  },
  {
    id: "documentation",
    label: "Documentation",
    shortLabel: "Documentation",
    shortDescription: "Arborescence documentaire, guides et procédures PDF",
    href: "/documentation",
    icon: BookOpen,
    accent: "cyan",
  },
];

export const SETTINGS_NAV_ITEM: NavItem = {
  id: "parametres",
  label: "Paramètres",
  shortLabel: "Paramètres",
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
