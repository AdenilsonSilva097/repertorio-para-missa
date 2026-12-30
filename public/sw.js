// Versão do app: 0.8.0. Mudar esta linha a cada release faz o app instalado mostrar "Há uma versão nova"
// (o navegador só procura o service worker novo quando este arquivo muda).
//
// v4: não guarda as trocas de tela (RSC) e não assume sozinho: a versão nova espera o "Atualizar" do
// aviso (components/sw-registrar.tsx), para não recarregar o app no meio de uma celebração.
// Trocar o nome apaga, na ativação, o cache antigo (que tinha as trocas de tela guardadas).
const CACHE_NAME = "repertorio-missa-v4";
const STATIC_ASSETS = ["/", "/login"];

self.addEventListener("install", (event) => {
  // Sem skipWaiting aqui: com uma versão já no ar, a nova espera o pedido de atualizar (abaixo). Na
  // primeira visita não há o que esperar, e ela assume direto.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)));
});

self.addEventListener("message", (event) => {
  // "Atualizar", no aviso de versão nova: a versão que estava esperando assume, e a tela recarrega.
  if (event.data && event.data.tipo === "ATUALIZAR") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// ------------------------------------------------------------------------------------------------
// As notificações (023): o que o servidor manda (src/lib/avisos-servidor.ts) vira um aviso no aparelho
// ------------------------------------------------------------------------------------------------

const telasDoApp = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

self.addEventListener("push", (event) => {
  let aviso = {};
  try {
    aviso = event.data ? event.data.json() : {};
  } catch {
    // Veio sem texto (ou estragado): o navegador exige um aviso de qualquer jeito, e fica o geral.
  }
  const mostrar = self.registration.showNotification(aviso.titulo || "Repertório para Missa", {
    body: aviso.texto || "Há uma novidade nos seus repertórios salvos.",
    icon: "/icons/icon-192.png",
    // O desenho pequeno da barra do Android: ele só usa a transparência.
    badge: "/icons/aviso-96.png",
    lang: "pt-BR",
    data: { url: aviso.url || "/repertorios" },
    // Dois avisos do mesmo repertório: fica o último, e ele toca de novo.
    ...(aviso.tag ? { tag: aviso.tag, renotify: true } : {}),
  });
  // O app aberto atualiza o sinal da aba Salvos.
  const contar = telasDoApp().then((telas) => telas.forEach((tela) => tela.postMessage({ tipo: "AVISO" })));
  event.waitUntil(Promise.all([mostrar, contar]));
});

/* A tela aberta troca de página sozinha (components/novidades.tsx), sem recarregar nem perder o que está sendo feito.
   Se ela não responde (uma versão antiga do app), o endereço abre do jeito comum. */
function pedirParaAbrir(tela, url) {
  return new Promise((pronto) => {
    const canal = new MessageChannel();
    const desistir = setTimeout(() => pronto(false), 2500);
    canal.port1.onmessage = () => {
      clearTimeout(desistir);
      pronto(true);
    };
    tela.postMessage({ tipo: "ABRIR", url }, [canal.port2]);
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || "/repertorios", self.location.origin);
  if (destino.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const telas = await telasDoApp();
      const tela = telas.find((t) => t.visibilityState === "visible") || telas[0];
      if (tela) {
        const naFrente = await tela.focus().catch(() => null);
        if (naFrente && (await pedirParaAbrir(naFrente, destino.pathname))) return;
      }
      await self.clients.openWindow(destino.href);
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Skip non-GET requests and browser extensions
  if (request.method !== "GET") return;
  if (request.url.startsWith("chrome-extension://")) return;

  // Só os arquivos do próprio app. Outros endereços (o Supabase: banco, login e
  // PDFs) vão sempre direto à rede: guardados aqui, a consulta seguinte voltava
  // com a resposta anterior (o momento recém-criado não aparecia). Antes isso era
  // decidido por "supabase" no endereço, que não vale para um Supabase local.
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Rotas de API e de login: sempre direto à rede.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  // Trocas de tela do Next (RSC: "?_rsc=" ou o cabeçalho RSC): sempre direto à rede. Guardadas, depois de
  // um deploy a troca de tela podia mostrar a tela antiga.
  if (url.searchParams.has("_rsc") || request.headers.get("RSC") === "1") return;

  // Navegações (HTML): network-first. Garante que o usuário online sempre
  // receba a versão mais recente após um deploy (evita servir um shell antigo
  // que referencia chunks já removidos). Cai para o cache apenas offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse.ok) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(request)) || (await cache.match("/"));
        })
    );
    return;
  }

  // Demais GET (assets estáticos do Next, com hash imutável no nome, e os ícones):
  // stale-while-revalidate.
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cachedResponse = await cache.match(request);
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (networkResponse.ok) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
