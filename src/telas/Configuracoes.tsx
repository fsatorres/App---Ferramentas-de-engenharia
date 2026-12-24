import { useEffect, useRef, useState } from 'react';
import { banco } from '../estudos/banco';
import { lerPerfil, salvarPerfil } from '../estudos/estudos';
import type { Perfil } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import { Arquivo, Campo } from './Campo';
import { pedirPersistencia } from './preferencias';

const LIMITE_LOGO = 1024 * 1024; // bytes
const ASSINATURAS: Record<string, number[]> = { 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/jpeg': [0xff, 0xd8, 0xff] };

async function lerLogotipo(arquivo: File): Promise<string> {
  if (arquivo.size > LIMITE_LOGO) throw new Error('O logotipo passa de 1 MB. Reduza a imagem e tente de novo.');
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  // Pelo conteúdo, não pela extensão: um arquivo renomeado quebraria o relatório.
  const tipo = Object.entries(ASSINATURAS).find(([, inicio]) => inicio.every((b, i) => bytes[i] === b))?.[0];
  if (!tipo) throw new Error('Use uma imagem PNG ou JPEG.');
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${tipo};base64,${btoa(binario)}`;
}

export function Configuracoes() {
  const [perfil, definir] = useState<Perfil>();
  const [situacao, definirSituacao] = useState('');
  const [falha, definirFalha] = useState('');
  const atual = useRef<Perfil>(undefined);
  const gravacao = useRef(0);

  useEffect(() => {
    let vivo = true;
    lerPerfil().then(
      (p) => {
        if (!vivo) return;
        atual.current = p;
        definir(p);
      },
      (e) => vivo && definirFalha(`Não foi possível ler o perfil. ${mensagemDe(e)}`),
    );
    return () => { vivo = false; };
  }, []);

  // Grava a cada alteração, na ordem em que acontecem.
  async function mudar(mudanca: Partial<Perfil>) {
    const novo = { ...atual.current!, ...mudanca };
    atual.current = novo;
    definir(novo);
    definirFalha('');
    const minha = ++gravacao.current;
    try {
      // Só o campo alterado vai por cima do que está gravado: o resto pode ter mudado (importação).
      await banco.transaction('rw', banco.config, async () => salvarPerfil({ ...(await lerPerfil()), ...mudanca }));
      pedirPersistencia();
      if (minha === gravacao.current) definirSituacao('Perfil salvo');
    } catch (e) {
      if (minha !== gravacao.current) return;
      definirSituacao('');
      definirFalha(mensagemDe(e));
    }
  }

  async function escolherLogotipo(arquivo: File) {
    definirFalha('');
    try {
      await mudar({ logotipo: await lerLogotipo(arquivo) });
    } catch (e) {
      definirFalha(mensagemDe(e));
    }
  }

  if (!perfil) return falha ? <p className="alerta" role="alert">{falha}</p> : <p>Carregando…</p>;

  return (
    <section className="pagina estreita">
      <h2>Configurações</h2>
      <p className="ajuda">Dados profissionais que entram nos estudos novos e no relatório.</p>
      <Campo rotulo="Responsável técnico" valor={perfil.responsavel} aoMudar={(responsavel) => void mudar({ responsavel })} />
      <Campo rotulo="Registro profissional" valor={perfil.registro} aoMudar={(registro) => void mudar({ registro })} />

      <h3>Logotipo</h3>
      <p className="ajuda">PNG ou JPEG, até 1 MB.</p>
      {perfil.logotipo && <img className="logotipo" src={perfil.logotipo} alt="Logotipo atual" />}
      <div className="botoes">
        <Arquivo rotulo="Escolher imagem" aceita="image/png,image/jpeg" aoEscolher={escolherLogotipo} />
        {perfil.logotipo && <button type="button" onClick={() => void mudar({ logotipo: null })}>Remover logotipo</button>}
      </div>
      {falha && <p className="alerta" role="alert">{falha}</p>}
      <p className="situacao" aria-live="polite">{situacao}</p>
    </section>
  );
}
