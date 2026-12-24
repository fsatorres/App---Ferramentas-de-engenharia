import { useCallback, useEffect, useRef, useState } from 'react';

// A página aberta é da mesma compilação que ficou guardada? Não é se houve publicação no meio.
async function paginaGuardada(): Promise<boolean> {
  const pasta = new URL('assets/', document.baseURI).href;
  const usados = [...document.querySelectorAll('script[src], link[rel="stylesheet"]')]
    .map((no) => (no as HTMLScriptElement).src || (no as HTMLLinkElement).href)
    .filter((url) => url.startsWith(pasta));
  const achados = await Promise.all(usados.map((url) => caches.match(url, { ignoreVary: true })));
  return achados.every(Boolean);
}

// Instala o service worker (só na versão compilada) e diz quando o app ficou disponível sem
// internet e quando há uma versão nova esperando. A página só recarrega quando se escolhe "Atualizar", aqui ou em
// outra janela (nesse caso, por src/sw.ts).
export function useVersao() {
  const [pronto, definirPronto] = useState(false);
  const [nova, definirNova] = useState(false);
  const [falhou, definirFalhou] = useState(false);
  const registro = useRef<ServiceWorkerRegistration>(undefined);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const servicos = navigator.serviceWorker;

    async function instalar() {
      const antes = await servicos.getRegistration();
      const jaInstalado = Boolean(antes?.active);
      let atual: ServiceWorkerRegistration;
      try {
        atual = await servicos.register(new URL('sw.js', document.baseURI));
      } catch (erro) {
        if (jaInstalado) return; // o que já está guardado continua valendo
        throw erro;
      }
      registro.current = atual;
      // Instalado com outro já valendo: é uma versão nova, mesmo que outra janela a aplique depois.
      const observar = (servico: ServiceWorker | null) => {
        const conferir = () => {
          if (servico?.state === 'installed' && atual.active) definirNova(true);
          // A primeira instalação não se completou.
          if (servico?.state === 'redundant' && !atual.active) definirFalhou(true);
        };
        servico?.addEventListener('statechange', conferir);
        conferir();
      };
      atual.addEventListener('updatefound', () => observar(atual.installing));
      observar(atual.installing);
      observar(atual.waiting);
      if (!jaInstalado) {
        await servicos.ready;
        if (await paginaGuardada()) definirPronto(true);
        else definirNova(true);
      }
    }

    // Sem service worker o app funciona igual; só não abre sem internet.
    instalar().catch(() => definirFalhou(true));
  }, []);

  const aplicar = useCallback(() => {
    const espera = registro.current?.waiting;
    if (!espera) {
      window.location.reload(); // outra janela já aplicou a versão nova
      return;
    }
    espera.addEventListener('statechange', () => {
      // Substituída por outra mais nova no meio do caminho: recarregar serve do mesmo jeito.
      if (espera.state === 'activated' || espera.state === 'redundant') window.location.reload();
    });
    espera.postMessage('aplicar');
  }, []);

  const fecharPronto = useCallback(() => definirPronto(false), []);
  const fecharNova = useCallback(() => definirNova(false), []);
  const fecharFalhou = useCallback(() => definirFalhou(false), []);

  return { pronto, nova, falhou, aplicar, fecharPronto, fecharNova, fecharFalhou };
}
