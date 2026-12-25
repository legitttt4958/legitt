// Legitt Aplicativo: decide o que mostrar conforme a etapa do login
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CONFIGURADO } from "../config";
import type { Backend } from "../dados/backend";
import type { Etapa } from "../dados/tipos";
import { abasDe, podeVer, type IdAba } from "../acesso/abas";
import { Carregando, ErroTela, ProvedorTorradas } from "../ui/componentes";
import { CtxPortal, limparGuarda } from "./contexto";
import { Casca } from "./Casca";
import { useRota, type Rota } from "./rota";
import {
  TelaDefinirSenha, TelaEntrar, TelaNaoConfigurado, TelaSemFuncao,
} from "../telas/Entrada";
import { Dashboard, PainelOperacional, SiteVerificacao } from "../telas/Abas";
import { Crm, Desempenho, Financeiro } from "../telas/Gestao";
import { Fila } from "../telas/Operacao";
import { Autenticacoes } from "../telas/Autenticacoes";
import { Administracao } from "../telas/Administracao";

function Aba({ id, rota }: { id: IdAba; rota: Rota }) {
  switch (id) {
    case "dashboard": return <Dashboard rota={rota} />;
    case "fila": return <Fila rota={rota} />;
    case "painel": return <PainelOperacional />;
    case "autenticacoes": return <Autenticacoes rota={rota} />;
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
      const nova = await api.etapa();
      // mesma pessoa, mesma função: não redesenha o que está aberto
      setEtapa((antes) => (JSON.stringify(antes) === JSON.stringify(nova) ? antes : nova));
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [api]);

  useEffect(() => { void atualizar(); return api.aoMudarSessao(() => void atualizar()); }, [api, atualizar]);

  const sair = useCallback(() => { void api.sair(); }, [api]);

  // outra pessoa entrou (ou saiu): nada do que estava na memória continua
  const quem = etapa?.tipo === "portal" ? `${etapa.perfil.id}:${etapa.perfil.papel}` : "";
  const antes = useRef(quem);
  if (antes.current !== quem) { antes.current = quem; limparGuarda(); }

  const contexto = useMemo(() => etapa?.tipo === "portal"
    ? { api, perfil: etapa.perfil, recarregarSessao: () => void atualizar() }
    : null, [api, etapa, atualizar]);

  if (erro && etapa?.tipo !== "portal") return <main className="entrada-pagina"><ErroTela texto={erro} tentar={() => void atualizar()} /></main>;
  if (!etapa) return <main className="entrada-pagina"><Carregando texto="Abrindo o aplicativo…" /></main>;

  switch (etapa.tipo) {
    case "entrar": return <TelaEntrar api={api} aviso={etapa.aviso} />;
    case "definir_senha": return <TelaDefinirSenha api={api} motivo={etapa.motivo} aoConcluir={() => void atualizar()} />;
    case "sem_funcao": return <TelaSemFuncao perfil={etapa.perfil} aoSair={sair} />;
    case "portal": {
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
