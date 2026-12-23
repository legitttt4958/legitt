-- ============================================================================
-- Portal Legitt · Fase 1 · Base
-- Funções da equipe, permissões no banco (RLS), clientes e lojas, solicitações
-- (forma mínima, completada na fase 3), avisos e registro permanente de ações.
--
-- Regra de ouro: toda proteção está aqui, no banco. Esconder um botão na tela
-- não protege nada.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Funções de cada pessoa
-- ---------------------------------------------------------------------------
create type public.papel as enum ('admin', 'autenticador', 'atendimento', 'loja');

-- ---------------------------------------------------------------------------
-- Clientes e lojas parceiras (o CRM completo chega na fase 5)
-- ---------------------------------------------------------------------------
create table public.clientes (
  id              uuid primary key default gen_random_uuid(),
  tipo            text not null default 'cliente' check (tipo in ('cliente', 'loja')),
  nome            text not null check (length(trim(nome)) between 1 and 120),
  instagram       text check (instagram is null or length(instagram) <= 60),
  -- @ do Instagram sem "@", espaços e maiúsculas: junta cadastros repetidos
  instagram_norm  text generated always as (
                    nullif(lower(regexp_replace(coalesce(instagram, ''), '[@\s]', '', 'g')), '')
                  ) stored,
  email           text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  observacoes     text,
  criado_em       timestamptz not null default now(),
  criado_por      uuid default auth.uid() references auth.users (id) on delete set null
);
create unique index clientes_instagram_unico on public.clientes (instagram_norm) where instagram_norm is not null;
create index clientes_nome on public.clientes (lower(nome));

-- ---------------------------------------------------------------------------
-- Perfis: uma linha por pessoa com acesso ao portal
-- ---------------------------------------------------------------------------
create table public.perfis (
  id            uuid primary key references auth.users (id) on delete cascade,
  nome          text not null default '',
  email         text not null default '',
  papel         public.papel,               -- vazio = ainda sem função
  loja_id       uuid references public.clientes (id) on delete restrict,
  ativo         boolean not null default false,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint loja_so_para_loja check ((papel = 'loja') = (loja_id is not null))
);

-- ---------------------------------------------------------------------------
-- Funções auxiliares usadas pelas permissões
-- security definer: leem perfis sem cair na própria regra de acesso
-- ---------------------------------------------------------------------------

-- Nível da sessão: 'aal2' quando a pessoa já passou pela verificação em duas etapas
create or replace function public.sessao_aal() returns text
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1')
$$;

-- Função que vale agora. Administrador sem a segunda etapa não vale nada
-- (só enxerga o próprio perfil, para poder concluir a verificação).
create or replace function public.papel_efetivo() returns public.papel
language sql stable security definer set search_path = '' as $$
  select case
           when p.papel = 'admin' and public.sessao_aal() <> 'aal2' then null
           else p.papel
         end
  from public.perfis p
  where p.id = auth.uid() and p.ativo
$$;

create or replace function public.eh_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.papel_efetivo() = 'admin', false)
$$;

create or replace function public.eh_equipe() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.papel_efetivo() in ('admin', 'autenticador', 'atendimento'), false)
$$;

create or replace function public.minha_loja() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.loja_id from public.perfis p
  where p.id = auth.uid() and p.ativo and p.papel = 'loja'
$$;

-- ---------------------------------------------------------------------------
-- Solicitações (forma mínima; a fase 3 acrescenta fotos, prazos e etapas)
-- ---------------------------------------------------------------------------
create table public.solicitacoes (
  id          uuid primary key default gen_random_uuid(),
  numero      bigint generated always as identity unique,
  cliente_id  uuid references public.clientes (id) on delete restrict,
  loja_id     uuid references public.clientes (id) on delete restrict,
  marca       text not null default '',
  categoria   text not null default '',
  estado      text not null default 'recebida' check (estado in (
                'recebida', 'na_fila', 'em_analise', 'aguardando_cliente',
                'emitida', 'entregue', 'cancelada')),
  criado_por  uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index solicitacoes_loja on public.solicitacoes (loja_id);
create index solicitacoes_estado on public.solicitacoes (estado);

-- ---------------------------------------------------------------------------
-- Avisos de cada pessoa (sino no topo)
-- ---------------------------------------------------------------------------
create table public.avisos (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  titulo      text not null,
  texto       text not null default '',
  link        text not null default '',
  lido_em     timestamptz,
  criado_em   timestamptz not null default now()
);
create index avisos_usuario on public.avisos (usuario_id, criado_em desc);

-- ---------------------------------------------------------------------------
-- Registro permanente: quem, quando, antes e depois. Nunca muda, nunca some.
-- ---------------------------------------------------------------------------
create table public.registro (
  id        bigint generated always as identity primary key,
  quando    timestamptz not null default now(),
  quem      uuid,
  quem_nome text not null default '',
  acao      text not null,
  alvo      text not null default '',
  antes     jsonb,
  depois    jsonb,
  motivo    text not null default ''
);
create index registro_quando on public.registro (quando desc);

create or replace function public.registro_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'O registro de ações não pode ser alterado nem apagado.';
end $$;
create trigger registro_sem_update before update or delete or truncate on public.registro
  for each statement execute function public.registro_imutavel();

-- Grava uma linha no registro. Usada pelos gatilhos e pelas funções de servidor.
create or replace function public.registrar(
  p_acao text, p_alvo text, p_antes jsonb, p_depois jsonb,
  p_motivo text default '', p_quem uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_quem uuid := coalesce(p_quem, auth.uid());
begin
  insert into public.registro (quem, quem_nome, acao, alvo, antes, depois, motivo)
  values (
    v_quem,
    coalesce((select nullif(p.nome, '') from public.perfis p where p.id = v_quem),
             (select p.email from public.perfis p where p.id = v_quem), 'sistema'),
    p_acao, coalesce(p_alvo, ''), p_antes, p_depois, coalesce(p_motivo, ''));
end $$;
revoke all on function public.registrar(text, text, jsonb, jsonb, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Perfil nasce junto com a conta
-- A primeira conta do projeto vira administrador. As outras só entram por
-- convite (a função de servidor "equipe" define a função de cada uma).
-- ---------------------------------------------------------------------------
create or replace function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_primeiro boolean := not exists (select 1 from public.perfis where papel = 'admin');
begin
  insert into public.perfis (id, email, nome, papel, ativo)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'nome', ''),
    case when v_primeiro then 'admin'::public.papel else null end,
    v_primeiro);
  if v_primeiro then
    perform public.registrar('equipe.primeiro_admin', coalesce(new.email, ''), null,
      jsonb_build_object('papel', 'admin'), 'Primeira conta do portal', new.id);
  end if;
  return new;
end $$;
create trigger perfil_da_conta after insert on auth.users
  for each row execute function public.criar_perfil();

-- Mudança de função, loja ou acesso fica registrada. Nunca deixa o portal sem
-- nenhum administrador ativo.
create or replace function public.perfil_mudou() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.atualizado_em := now();
  if (old.papel = 'admin' and old.ativo) and not (new.papel = 'admin' and new.ativo) then
    if not exists (select 1 from public.perfis
                   where papel = 'admin' and ativo and id <> old.id) then
      raise exception 'O portal precisa de pelo menos um administrador ativo.';
    end if;
  end if;
  if old.papel is distinct from new.papel or old.ativo is distinct from new.ativo
     or old.loja_id is distinct from new.loja_id or old.nome is distinct from new.nome then
    perform public.registrar(
      'equipe.alteracao', new.email,
      jsonb_build_object('nome', old.nome, 'papel', old.papel, 'ativo', old.ativo, 'loja_id', old.loja_id),
      jsonb_build_object('nome', new.nome, 'papel', new.papel, 'ativo', new.ativo, 'loja_id', new.loja_id),
      coalesce(current_setting('legitt.motivo', true), ''),
      nullif(current_setting('legitt.quem', true), '')::uuid);
  end if;
  return new;
end $$;
create trigger perfil_alteracao before update on public.perfis
  for each row execute function public.perfil_mudou();

-- ---------------------------------------------------------------------------
-- Permissões (RLS) em todas as tabelas
-- ---------------------------------------------------------------------------
alter table public.clientes     enable row level security;
alter table public.perfis       enable row level security;
alter table public.solicitacoes enable row level security;
alter table public.avisos       enable row level security;
alter table public.registro     enable row level security;

-- Visitante sem login não lê nem grava nada direto nas tabelas.
-- O formulário público e o site de verificação (fase 4) passam por funções de servidor.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on function public.papel_efetivo() from anon;
revoke all on function public.minha_loja() from anon;
alter default privileges in schema public revoke all on tables from anon;

-- perfis: cada um vê o seu; a equipe vê a equipe (para distribuir trabalho);
-- ninguém altera perfis pelo navegador: mudanças passam pela função "equipe".
create policy "perfil: o próprio" on public.perfis for select to authenticated
  using (id = auth.uid());
create policy "perfil: equipe vê equipe" on public.perfis for select to authenticated
  using (public.eh_equipe() and papel in ('admin', 'autenticador', 'atendimento'));
create policy "perfil: administrador vê todos" on public.perfis for select to authenticated
  using (public.eh_admin());
revoke insert, update, delete on public.perfis from authenticated;

-- clientes: equipe vê todos; loja vê só o próprio cadastro.
-- Cadastro e edição: administrador e atendimento. Apagar: só administrador.
create policy "clientes: equipe vê" on public.clientes for select to authenticated
  using (public.eh_equipe());
create policy "clientes: loja vê a si mesma" on public.clientes for select to authenticated
  using (id = public.minha_loja());
create policy "clientes: cadastrar" on public.clientes for insert to authenticated
  with check (public.papel_efetivo() in ('admin', 'atendimento'));
create policy "clientes: editar" on public.clientes for update to authenticated
  using (public.papel_efetivo() in ('admin', 'atendimento'))
  with check (public.papel_efetivo() in ('admin', 'atendimento'));
create policy "clientes: apagar" on public.clientes for delete to authenticated
  using (public.eh_admin());

-- solicitações: equipe vê todas; loja vê e cria só as próprias.
create policy "solicitações: equipe vê" on public.solicitacoes for select to authenticated
  using (public.eh_equipe());
create policy "solicitações: loja vê as suas" on public.solicitacoes for select to authenticated
  using (loja_id is not null and loja_id = public.minha_loja());
create policy "solicitações: equipe cria" on public.solicitacoes for insert to authenticated
  with check (public.eh_equipe() and criado_por = auth.uid());
create policy "solicitações: loja cria as suas" on public.solicitacoes for insert to authenticated
  with check (loja_id is not null and loja_id = public.minha_loja() and criado_por = auth.uid());
create policy "solicitações: equipe atualiza" on public.solicitacoes for update to authenticated
  using (public.eh_equipe()) with check (public.eh_equipe());
revoke delete on public.solicitacoes from authenticated;
-- A loja não escolhe estado nem número: só cria como "recebida".
create or replace function public.solicitacao_da_loja() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.papel_efetivo() = 'loja' and new.estado <> 'recebida' then
    raise exception 'A loja só envia solicitações novas.';
  end if;
  return new;
end $$;
create trigger solicitacao_da_loja before insert on public.solicitacoes
  for each row execute function public.solicitacao_da_loja();

-- avisos: cada um vê e marca como lido só os seus.
create policy "avisos: os meus" on public.avisos for select to authenticated
  using (usuario_id = auth.uid());
create policy "avisos: marcar como lido" on public.avisos for update to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
revoke insert, delete on public.avisos from authenticated;
revoke update on public.avisos from authenticated;
grant update (lido_em) on public.avisos to authenticated;

-- registro: só administrador lê; ninguém grava pelo navegador.
create policy "registro: administrador lê" on public.registro for select to authenticated
  using (public.eh_admin());
revoke insert, update, delete, truncate on public.registro from authenticated;

-- ---------------------------------------------------------------------------
-- Contagens do resumo (Dashboard, Fila, Painel): respeitam as permissões
-- ---------------------------------------------------------------------------
create or replace function public.resumo_solicitacoes()
returns table (estado text, quantidade bigint)
language sql stable security invoker set search_path = '' as $$
  select s.estado, count(*) from public.solicitacoes s group by s.estado
$$;
revoke all on function public.resumo_solicitacoes() from anon;

-- ---------------------------------------------------------------------------
-- Lojas parceiras iniciais
-- ---------------------------------------------------------------------------
insert into public.clientes (tipo, nome, criado_por) values
  ('loja', 'Suez Marine Club', null),
  ('loja', 'FR Club', null);

-- ---------------------------------------------------------------------------
-- Alteração de perfil feita pela função de servidor "equipe" (convites,
-- função, loja, ativar e desativar). Só o servidor chama; o registro guarda
-- quem pediu e o motivo.
-- ---------------------------------------------------------------------------
create or replace function public.equipe_alterar(
  p_quem uuid, p_alvo uuid, p_nome text, p_papel public.papel,
  p_loja uuid, p_ativo boolean, p_motivo text default ''
) returns public.perfis
language plpgsql security definer set search_path = '' as $$
declare
  v public.perfis;
begin
  perform set_config('legitt.quem', p_quem::text, true);
  perform set_config('legitt.motivo', coalesce(p_motivo, ''), true);
  if p_loja is not null and not exists (
       select 1 from public.clientes where id = p_loja and tipo = 'loja') then
    raise exception 'Loja parceira não encontrada.';
  end if;
  update public.perfis set
    nome    = coalesce(nullif(trim(p_nome), ''), nome),
    papel   = p_papel,
    loja_id = case when p_papel = 'loja' then p_loja else null end,
    ativo   = p_ativo
  where id = p_alvo
  returning * into v;
  if v.id is null then
    raise exception 'Pessoa não encontrada.';
  end if;
  return v;
end $$;
revoke all on function public.equipe_alterar(uuid, uuid, text, public.papel, uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.equipe_alterar(uuid, uuid, text, public.papel, uuid, boolean, text)
  to service_role;
grant execute on function public.registrar(text, text, jsonb, jsonb, text, uuid) to service_role;
