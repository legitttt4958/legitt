# Portal Legitt

Portal de operação da Legitt: fila, análise, certificados, clientes, financeiro e site público de verificação.
Publicado em `legitttt4958.github.io/legitt/portal/` (prévia) enquanto o app atual segue na raiz.

## Peças

| Pasta | O que é |
|---|---|
| `src/` | Telas (React + TypeScript + Vite). Só a chave **pública** do Supabase chega ao navegador. |
| `supabase/migrations/` | Banco: tabelas, funções e permissões (RLS). Toda proteção está aqui. |
| `supabase/functions/` | Funções de servidor (equipe; depois emissão, e-mail, verificação). |
| `testes/` | Testes de permissões (Vitest) e de telas (Playwright), contra o Supabase local. |

Nunca grave neste repositório: chave secreta, senha, dado de cliente, foto de peça ou chave de assinatura.

## Rodar e testar no computador

```bash
npm ci
npx supabase start          # banco, login e funções locais (precisa de Docker)
npx supabase db reset       # aplica as migrações do zero
npx vite                    # http://127.0.0.1:5173/legitt/portal/
npm test                    # permissões do banco
node testes/telas.e2e.mjs   # telas de ponta a ponta
npm run build:demo          # prévia com dados fictícios em dist-demo/
```

Para o `vite` local, crie `.env.development.local` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_CHAVE`
(valores de `npx supabase status`).

## Publicação

Cada envio ao ramo `portal` roda `.github/workflows/portal.yml`, que monta o portal e copia o resultado
para a pasta `portal/` do ramo `main`.
