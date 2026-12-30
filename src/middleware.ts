import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_DO_DESTINO, destinoValido, OPCOES_DO_DESTINO } from "@/lib/destino";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({
            request: { headers: request.headers },
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // Rotas públicas que não precisam de login
  const publicPaths = ["/login", "/auth/callback"];
  const isPublic = publicPaths.some((p) => pathname.startsWith(p));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const paraOLogin = NextResponse.redirect(url);
    // A pessoa abriu este endereço (o link de um repertório): depois de entrar, vai para ele. Uma busca do próprio
    // app (o service worker guarda a tela inicial ao instalar) não conta.
    const modo = request.headers.get("sec-fetch-mode");
    if (modo === null || modo === "navigate") {
      if (pathname === "/") paraOLogin.cookies.delete(COOKIE_DO_DESTINO);
      else paraOLogin.cookies.set(COOKIE_DO_DESTINO, pathname + request.nextUrl.search, OPCOES_DO_DESTINO);
    }
    return paraOLogin;
  }

  if (user && pathname === "/login") {
    const destino = destinoValido(request.cookies.get(COOKIE_DO_DESTINO)?.value) ?? "/";
    const aoApp = NextResponse.redirect(new URL(destino, request.nextUrl));
    aoApp.cookies.delete(COOKIE_DO_DESTINO);
    return aoApp;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|favicon\\.svg|favicon-96x96\\.png|apple-touch-icon\\.png|api/|manifest\\.webmanifest|sw\\.js|icons/).*)",
  ],
};
