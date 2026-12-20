import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";

import { SITE_ORIGIN } from "@/lib/site";

import "./globals.css";

const oswald = localFont({
  src: "../../public/fonts/Oswald_600SemiBold.ttf",
  display: "swap",
  weight: "600",
  style: "normal",
  variable: "--font-oswald",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: {
    default: "himjlean",
    template: "%s — himjlean",
  },
  description:
    "Serveur MCP et interface web pour gérer vos tâches de développement depuis votre agent de code.",
  icons: {
    icon: [
      {
        url: "/images/himj-cameleon-noir.svg",
        media: "(prefers-color-scheme: light)",
        type: "image/svg+xml",
      },
      {
        url: "/images/himj-cameleon-blanc.svg",
        media: "(prefers-color-scheme: dark)",
        type: "image/svg+xml",
      },
    ],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      className={oswald.variable}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body>
        {/* Thème de l'espace himjlean, posé avant le premier affichage pour éviter un flash. */}
        <Script id="himjlean-theme" strategy="beforeInteractive">
          {`try{var t=localStorage.getItem("himjlean-theme");document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}`}
        </Script>
        {children}
      </body>
    </html>
  );
}
