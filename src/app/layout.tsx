import type { Metadata } from "next";
import { Inter, Outfit } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { GeminiProvider } from "@/lib/gemini/settings";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "UNIVEReSANTE VR — Pédagogie Médicale Immersive & Gestion des ECOS",
  description:
    "Plateforme UNIVEReSANTE (UVSQ / UFR Simone Veil – Santé / Paris-Saclay) dédiée à la pédagogie médicale en réalité virtuelle, aux ECOS R2C et à la médiathèque clinique.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${inter.variable} ${outfit.variable}`}>
      <body className="min-h-screen bg-[#F8FAFC] font-sans text-[#0B1E36] antialiased">
        <AuthProvider>
          <GeminiProvider>{children}</GeminiProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
