// Portal Legitt: decide o que mostrar conforme a etapa do login
import { useCallback, useEffect, useMemo, useState } from "react";
import { CONFIGURADO } from "../config";
import type { Backend } from "../dados/backend";
import type { Etapa } from "../dados/tipos";
import { abasDe, podeVer, type IdAba } from "../acesso/abas";
import { Carregando, ErroTela, ProvedorTorradas } from "../ui/componentes";
import { CtxPortal } from "./contexto";
import { Casca } from "./Casca";
import { useRota, type Rota } from "./rota";
import {
  TelaCadastrarDoisFatores, TelaDefinirSenha, TelaEntrar, TelaNaoConfigurado, TelaSemFuncao, TelaVerificarDoisFatores,
} from "../telas/Entrada";
import { Autenticacoes, Crm, Dashboard, Desempenho, Fila, Financeiro, PainelOperacional, SiteVerificacao } from "../telas/Abas";
import { Administracao } from "../telas/Administracao";

const PEDIDO_2FA = "legitt-portal:cadastrar-2fa";

function Aba({ id, rota }: { id: IdAba; rota: Rota }) {
  switch (id) {
    case "dashboard": return <Dashboard />;
    case "fila": return <Fila rota={rota} />;
    case "painel": return <PainelOperacional />;
    case "autenticacoes": return <Autenticacoes />;
    case "crm": return <Crm rota={rota} />;
    case "site": return <SiteVerificacao />;
    case "desempenho": return <Desempenho />;
    case "financeiro": return <Financeiro />;
    case "administracao": return <Administracao rota={rota} />;
  }
}

function Portal({ api }: { api: Backend }) {
  const [etapa, setEtapa] = useState<Etapa | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const rota = useRota();

  const atualizar = useCallback(async () => {
    try {
      setErro(null);
      setEtapa(await api.etapa());
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [api]);

  useEffect(() => { void atualizar(); return api.aoMudarSessao(() => void atualizar()); }, [api, atualizar]);

  const sair = useCallback(() => { void api.sair(); }, [api]);

  const contexto = useMemo(() => etapa?.tipo === "portal"
    ? { api, perfil: etapa.perfil, doisFatores: etapa.doisFatores, recarregarSessao: () => void atualizar() }
    : null, [api, etapa, atualizar]);

  if (erro) return <main className="entrada-pagina"><ErroTela texto={erro} tentar={() => void atualizar()} /></main>;
  if (!etapa) return <main className="entrada-pagina"><Carregando texto="Abrindo o portal…" /></main>;

  switch (etapa.tipo) {
    case "entrar": return <TelaEntrar api={api} aviso={etapa.aviso} />;
    case "definir_senha": return <TelaDefinirSenha api={api} motivo={etapa.motivo} aoConcluir={() => void atualizar()} />;
    case "cadastrar_2fa": return <TelaCadastrarDoisFatores api={api} obrigatorio={etapa.obrigatorio} aoConcluir={() => void atualizar()} aoSair={sair} />;
    case "verificar_2fa": return <TelaVerificarDoisFatores api={api} fatorId={etapa.fatorId} aoConcluir={() => void atualizar()} aoSair={sair} />;
    case "sem_funcao": return <TelaSemFuncao perfil={etapa.perfil} aoSair={sair} />;
    case "portal": {
      if (sessionStorage.getItem(PEDIDO_2FA) && !etapa.doisFatores) {
        return <TelaCadastrarDoisFatores api={api} obrigatorio={false}
          aoConcluir={() => { sessionStorage.removeItem(PEDIDO_2FA); void atualizar(); }}
          aoSair={() => { sessionStorage.removeItem(PEDIDO_2FA); void atualizar(); }} />;
      }
      sessionStorage.removeItem(PEDIDO_2FA);
      const papel = etapa.perfil.papel!;
      const aba: IdAba = rota.aba && podeVer(papel, rota.aba) ? rota.aba : abasDe(papel)[0].id;
      return (
        <CtxPortal.Provider value={contexto}>
          <Casca aba={aba}>
            <Aba id={aba} rota={rota} />
          </Casca>
        </CtxPortal.Provider>
      );
    }
  }
}

export function App({ api }: { api: Backend | null }) {
  if (!CONFIGURADO || !api) return <TelaNaoConfigurado />;
  return (
    <ProvedorTorradas>
      <Portal api={api} />
    </ProvedorTorradas>
  );
}
