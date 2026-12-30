import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Literata } from "next/font/google";
import "./globals.css";
import { Navegacao } from "@/components/navegacao";
import { AuthProvider } from "@/components/auth-provider";
import { ConfirmacaoProvider } from "@/components/confirmacao";
import { EnderecoAntigo } from "@/components/endereco-antigo";
import { NovidadesProvider } from "@/components/novidades";
import { ServiceWorkerRegistrar } from "@/components/sw-registrar";
import NextTopLoader from "nextjs-toploader";
import { ThemeProvider } from "next-themes";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/* Títulos: o nome da tela, da missa e do canto (o ar de livro litúrgico). */
const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Repertório para Missa",
  description: "Gerenciador de repertório musical para missas católicas",
  applicationName: "Repertório para Missa",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Repertório",
  },
  formatDetection: {
    telephone: false,
  },
};

/* A barra do celular no PWA: marinho, a cor do ícone. */
export const viewport: Viewport = {
  themeColor: "#002449",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} ${literata.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Repertório" />
        <meta name="mobile-web-app-capable" content="yes" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png" />
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <NextTopLoader color="#C78824" showSpinner={false} height={2} />
          {/* Antes de tudo: o aviso (a mudança de endereço ou a versão nova) é uma faixa presa no alto, acima do
              cabeçalho. */}
          <EnderecoAntigo />
          <ServiceWorkerRegistrar />
          <AuthProvider>
            <ConfirmacaoProvider>
              <NovidadesProvider>
                <Navegacao />
                {/* O espaço das abas de baixo (celular): o conteúdo não fica atrás delas. */}
                <main className="flex-1 pb-[var(--altura-abas)]">{children}</main>
              </NovidadesProvider>
            </ConfirmacaoProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
