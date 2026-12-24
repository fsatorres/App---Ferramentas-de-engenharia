import { useCallback, useEffect, useRef, useState } from 'react';

// Instala o service worker (só na versão compilada) e diz quando o app ficou disponível sem
// internet e quando há uma versão nova esperando. Nada aqui recarrega a página sozinho.
export function useVersao() {
  const [pronto, definirPronto] = useState(false);
  const [nova, definirNova] = useState(false);
  const registro = useRef<ServiceWorkerRegistration>(undefined);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const servicos = navigator.serviceWorker;

    async function instalar() {
      const antes = await servicos.getRegistration();
      const jaInstalado = Boolean(antes?.active);
      const atual = await servicos.register(new URL('sw.js', document.baseURI));
      registro.current = atual;
      // Instalado com outro já valendo: é uma versão nova, mesmo que outra janela a aplique depois.
      const observar = (servico: ServiceWorker | null) => {
        const conferir = () => {
          if (servico?.state === 'installed' && atual.active) definirNova(true);
        };
        servico?.addEventListener('statechange', conferir);
        conferir();
      };
      atual.addEventListener('updatefound', () => observar(atual.installing));
      observar(atual.installing);
      observar(atual.waiting);
      if (!jaInstalado) {
        await servicos.ready;
        definirPronto(true);
      }
    }

    // Sem service worker o app funciona igual; só não abre sem internet.
    instalar().catch(() => {});
  }, []);

  const aplicar = useCallback(() => {
    const espera = registro.current?.waiting;
    if (!espera) {
      window.location.reload(); // outra janela já aplicou a versão nova
      return;
    }
    espera.addEventListener('statechange', () => {
      if (espera.state === 'activated') window.location.reload();
    });
    espera.postMessage('aplicar');
  }, []);

  const fecharPronto = useCallback(() => definirPronto(false), []);
  const fecharNova = useCallback(() => definirNova(false), []);

  return { pronto, nova, aplicar, fecharPronto, fecharNova };
}
