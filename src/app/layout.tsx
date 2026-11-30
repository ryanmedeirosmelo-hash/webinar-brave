import type { Metadata } from "next";
import { Geist, Geist_Mono, Sora, DM_Sans, Roboto } from "next/font/google";
import "./globals.css";
import { SITE_TITLE } from "@/lib/brand";

/*
 * Fontes declaradas aqui valem para o site todo, e o Next PRÉ-CARREGA em todas
 * as rotas as que ficam com `preload` ligado. Só as duas que as páginas do lead
 * usam ficam pré-carregadas (DM Sans na captura, Roboto na sala); as demais
 * continuam disponíveis e só são baixadas quando alguma tela as usa — antes o
 * lead no 4G baixava as 5 famílias em toda página.
 */
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false, // painel
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

// Identidade "estúdio de TV" das páginas do lead (cadastro/sala):
// Sora = display dos títulos; DM Sans = corpo. Admin segue no Geist.
const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  preload: false, // só a página inicial
});

const dmSans = DM_Sans({
  variable: "--font-dm",
  subsets: ["latin"],
});

// Tema "player" (vermelho/branco com leitura de vídeo): Roboto é a fonte
// que dá a cara de player de vídeo. Usada só sob .hw-theme.
const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Nome da instalação (env NEXT_PUBLIC_SITE_TITLE) — nada hardcoded.
  title: SITE_TITLE,
};

// O GTM que ficava fixo aqui para /webinar-es agora vem da configuração do
// webinar (lib/tracking.ts). Sem ler os cabeçalhos da requisição, o layout raiz
// deixa de forçar renderização dinâmica em todas as rotas.
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} ${sora.variable} ${dmSans.variable} ${roboto.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
