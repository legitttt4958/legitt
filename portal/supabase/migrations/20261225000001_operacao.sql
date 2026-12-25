-- ============================================================================
-- Portal Legitt · Fase 3 · Operação
-- Solicitações completas, fotos, prazo de 30 minutos calculado no servidor,
-- assumir sem disputa, pausa por pedido de foto, avisos e tempo real.
--
-- Toda mudança de etapa passa por funções que conferem a função da pessoa.
-- Ninguém grava direto nas tabelas pelo navegador.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Regras da operação (uma linha só). Editáveis em Administração na fase 6.
-- ---------------------------------------------------------------------------
create table public.regras (
  id               int primary key default 1 check (id = 1),
  prazo_minutos    int not null default 30 check (prazo_minutos between 5 and 1440),
  aviso_minutos    int not null default 10 check (aviso_minutos between 1 and 120),
  precos           jsonb not null default '{"certificado": 16, "perfume": 20}'::jsonb,
  -- Fotos obrigatórias por grupo de categoria. "padrao" vale para o que não estiver em nenhum grupo.
  fotos            jsonb not null,
  -- Conferência automática: menor lado da foto e nitidez mínima
  foto_lado_minimo int not null default 600,
  foto_nitidez_min real not null default 20,
  -- e-mail de entrega (editável em Administração). {nome do cliente} e {número} são trocados no envio.
  email_assunto    text not null default 'Seu certificado Legitt está pronto · {número}',
  email_mensagem   text not null default 'Olá, {nome do cliente}, seu certificado/LC está pronto!',
  atualizado_em    timestamptz not null default now()
);
insert into public.regras (id, fotos) values (1, $j${
  "grupos": [
    {"nome": "Calçados", "categorias": ["Tênis", "Sandália", "Chinelo", "Babuche", "Sapato", "Sapatênis", "Bota"],
     "fotos": ["Lateral de fora", "Lateral de dentro", "Solado", "Etiqueta interna", "Palmilha"]},
    {"nome": "Bolsas e acessórios", "categorias": ["Bolsa", "Mochila", "Carteira", "Cinto"],
     "fotos": ["Frente", "Verso", "Logotipo de perto", "Etiqueta ou gravação interna", "Fecho ou zíper", "Costura de perto"]},
    {"nome": "Roupas", "categorias": ["Camiseta", "Camisa", "Moletom", "Jaqueta", "Calça", "Bermuda", "Shorts", "Polo", "Casaco", "Suéter", "Cardigã", "Colete", "Roupa íntima", "Meia", "Cachecol", "Lenço"],
     "fotos": ["Frente", "Verso", "Etiqueta da gola", "Etiqueta de composição", "Logotipo ou estampa de perto"]},
    {"nome": "Bonés e gorros", "categorias": ["Boné", "Gorro"],
     "fotos": ["Frente", "Lateral", "Etiqueta interna", "Parte de dentro"]},
    {"nome": "Óculos", "categorias": ["Óculos"],
     "fotos": ["Frente", "Haste por dentro", "Logotipo de perto", "Estojo"]},
    {"nome": "Perfume", "categorias": ["Perfume"],
     "fotos": ["Frasco de frente", "Fundo do frasco (lote)", "Caixa de frente", "Fundo da caixa (lote)", "Válvula sem a tampa"]}
  ],
  "padrao": ["Frente", "Verso", "Logotipo de perto", "Etiqueta"]
}$j$::jsonb);

alter table public.regras enable row level security;
create policy regras_ver on public.regras for select to authenticated
  using (public.papel_efetivo() is not null);
grant select on public.regras to authenticated;
grant select, insert, update, delete on public.regras to service_role;

-- Fotos obrigatórias de uma categoria (ou do serviço de perfume)
create or replace function public.fotos_obrigatorias(p_categoria text, p_servico text default 'certificado')
returns text[]
language sql stable security definer set search_path = '' as $$
  with r as (select fotos from public.regras where id = 1),
  g as (
    select gr from r, jsonb_array_elements(r.fotos -> 'grupos') gr
    where (p_servico = 'perfume' and gr ->> 'nome' = 'Perfume')
       or (p_servico <> 'perfume' and gr -> 'categorias' ? coalesce(p_categoria, ''))
    limit 1
  )
  select coalesce(
    (select array_agg(x) from g, jsonb_array_elements_text(g.gr -> 'fotos') x),
    (select array_agg(x) from r, jsonb_array_elements_text(r.fotos -> 'padrao') x))
$$;
revoke all on function public.fotos_obrigatorias(text, text) from public, anon;
grant execute on function public.fotos_obrigatorias(text, text) to authenticated;

-- Hora do servidor: as telas acertam o relógio por ela, para o prazo ser igual em todos os aparelhos
create or replace function public.agora() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;
revoke all on function public.agora() from public, anon;
grant execute on function public.agora() to authenticated;

-- ---------------------------------------------------------------------------
-- Solicitações: o que faltava para a operação
-- ---------------------------------------------------------------------------
alter table public.solicitacoes
  add column cliente_nome       text not null default '' check (length(cliente_nome) <= 120),
  add column instagram          text check (instagram is null or length(instagram) <= 60),
  add column email              text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column modelo             text not null default '' check (length(modelo) <= 120),
  add column servico            text not null default 'certificado' check (servico in ('certificado', 'perfume')),
  add column valor              numeric(10, 2) not null default 0,
  add column pagamento          text not null default 'pix' check (pagamento in ('pix', 'coins')),
  add column pago_em            timestamptz,
  add column pago_por           uuid references auth.users (id) on delete set null,
  add column observacoes        text not null default '' check (length(observacoes) <= 1000),
  add column origem             text not null default 'equipe' check (origem in ('equipe', 'loja', 'publico')),
  add column liberada_em        timestamptz,
  add column vence_em           timestamptz,
  add column pausada_em         timestamptz,
  add column estado_antes_pausa text,
  add column pedido_fotos       text not null default '',
  add column autenticador_id    uuid references auth.users (id) on delete set null,
  add column assumida_em        timestamptz,
  add column prioridade         int not null default 0 check (prioridade between -9 and 9),
  add column conferencia        jsonb not null default '{}'::jsonb,
  add column motivo_cancelamento text,
  add column certificado_id     text references public.certificados (id) on delete restrict,
  add column emitida_em         timestamptz,
  add column entregue_em        timestamptz,
  add column avisou_perto       boolean not null default false,
  add column avisou_atraso      boolean not null default false,
  add column atualizado_em      timestamptz not null default now();

create index solicitacoes_vence on public.solicitacoes (vence_em) where estado in ('na_fila', 'em_analise');
create index solicitacoes_autenticador on public.solicitacoes (autenticador_id);
create unique index solicitacoes_certificado on public.solicitacoes (certificado_id) where certificado_id is not null;

-- Gravar só pelas funções abaixo
drop policy if exists "solicitações: equipe cria" on public.solicitacoes;
drop policy if exists "solicitações: loja cria as suas" on public.solicitacoes;
drop policy if exists "solicitações: equipe atualiza" on public.solicitacoes;
drop trigger if exists solicitacao_da_loja on public.solicitacoes;
drop function if exists public.solicitacao_da_loja();
revoke insert, update, delete on public.solicitacoes from authenticated;

-- Quem pode ver uma solicitação (equipe, ou a loja dona dela)
create or replace function public.ve_solicitacao(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.solicitacoes s
    where s.id = p_id
      and (public.eh_equipe() or (s.loja_id is not null and s.loja_id = public.minha_loja())))
$$;
revoke all on function public.ve_solicitacao(uuid) from public, anon;
grant execute on function public.ve_solicitacao(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Fotos de cada solicitação (o arquivo fica no armazenamento privado "fotos")
-- ---------------------------------------------------------------------------
create table public.solicitacao_fotos (
  id              uuid primary key default gen_random_uuid(),
  solicitacao_id  uuid not null references public.solicitacoes (id) on delete restrict,
  caminho         text not null unique,
  rotulo          text not null default '' check (length(rotulo) <= 80),
  largura         int not null default 0,
  altura          int not null default 0,
  nitidez         real not null default 0,
  ok              boolean not null default true,
  enviada_por     uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em       timestamptz not null default now()
);
create index solicitacao_fotos_sol on public.solicitacao_fotos (solicitacao_id, criado_em);
alter table public.solicitacao_fotos enable row level security;
create policy fotos_ver on public.solicitacao_fotos for select to authenticated
  using (public.ve_solicitacao(solicitacao_id));
grant select on public.solicitacao_fotos to authenticated;
grant select, insert, update, delete on public.solicitacao_fotos to service_role;

-- ---------------------------------------------------------------------------
-- Linha do tempo de cada solicitação. Notas internas ficam só com a equipe.
-- ---------------------------------------------------------------------------
create table public.solicitacao_eventos (
  id              bigint generated always as identity primary key,
  solicitacao_id  uuid not null references public.solicitacoes (id) on delete restrict,
  quando          timestamptz not null default now(),
  quem            uuid default auth.uid(),
  quem_nome       text not null default '',
  tipo            text not null,
  texto           text not null default ''
);
create index solicitacao_eventos_sol on public.solicitacao_eventos (solicitacao_id, quando);
alter table public.solicitacao_eventos enable row level security;
create policy eventos_ver on public.solicitacao_eventos for select to authenticated
  using (public.eh_equipe() or (tipo <> 'nota' and public.ve_solicitacao(solicitacao_id)));
grant select on public.solicitacao_eventos to authenticated;
grant select, insert, update, delete on public.solicitacao_eventos to service_role;
grant usage, select on all sequences in schema public to service_role;

create or replace function public.nome_de(p uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(nome, '') from public.perfis where id = p), (select email from public.perfis where id = p), 'sistema')
$$;
revoke all on function public.nome_de(uuid) from public, anon, authenticated;

create or replace function public.evento(p_sol uuid, p_tipo text, p_texto text default '') returns void
language sql security definer set search_path = '' as $$
  insert into public.solicitacao_eventos (solicitacao_id, quem, quem_nome, tipo, texto)
  values (p_sol, auth.uid(), public.nome_de(auth.uid()), p_tipo, coalesce(p_texto, ''))
$$;
revoke all on function public.evento(uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Avisos (sino): para uma pessoa ou para quem tem certas funções
-- ---------------------------------------------------------------------------
create or replace function public.avisar(p_papeis public.papel[], p_titulo text, p_texto text, p_link text, p_pessoa uuid default null)
returns void
language sql security definer set search_path = '' as $$
  insert into public.avisos (usuario_id, titulo, texto, link)
  select p.id, p_titulo, coalesce(p_texto, ''), coalesce(p_link, '')
  from public.perfis p
  where p.ativo and ((p_pessoa is not null and p.id = p_pessoa) or (p_pessoa is null and p.papel = any (p_papeis)))
$$;
revoke all on function public.avisar(public.papel[], text, text, text, uuid) from public, anon, authenticated;

create or replace function public.titulo_sol(s public.solicitacoes) returns text
language sql immutable set search_path = '' as $$
  select '#' || s.numero || ' · ' || coalesce(nullif(trim(concat_ws(' · ', nullif(s.marca, ''), nullif(s.categoria, ''))), ''), 'Peça')
$$;

-- ---------------------------------------------------------------------------
-- Conferência: fotos obrigatórias que ainda faltam (ou que não passaram)
-- ---------------------------------------------------------------------------
create or replace function public.fotos_faltando(p_sol uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(o order by n), '{}')
  from public.solicitacoes s,
       unnest(public.fotos_obrigatorias(s.categoria, s.servico)) with ordinality as t(o, n)
  where s.id = p_sol
    and not exists (select 1 from public.solicitacao_fotos f where f.solicitacao_id = s.id and f.rotulo = t.o and f.ok)
$$;
revoke all on function public.fotos_faltando(uuid) from public, anon;
grant execute on function public.fotos_faltando(uuid) to authenticated;

-- Com fotos completas e pagamento confirmado, entra na fila e o prazo começa
create or replace function public.tentar_liberar(p_sol uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
  r public.regras;
begin
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.estado <> 'recebida' or s.pago_em is null or cardinality(public.fotos_faltando(p_sol)) > 0 then
    return false;
  end if;
  select * into r from public.regras where id = 1;
  update public.solicitacoes set estado = 'na_fila', liberada_em = now(),
    vence_em = now() + make_interval(mins => r.prazo_minutos),
    avisou_perto = false, avisou_atraso = false, atualizado_em = now()
  where id = p_sol;
  perform public.evento(p_sol, 'liberada', 'Fotos completas e pagamento confirmado. Prazo de ' || r.prazo_minutos || ' minutos começou.');
  perform public.avisar(array['admin', 'autenticador']::public.papel[], 'Novo item na fila',
    public.titulo_sol(s) || ' · ' || coalesce(nullif(s.cliente_nome, ''), 'cliente'), '#/fila?id=' || p_sol);
  return true;
end $$;
revoke all on function public.tentar_liberar(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Criar solicitação (equipe ou loja parceira)
-- ---------------------------------------------------------------------------
create or replace function public.criar_solicitacao(p jsonb) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  v_papel public.papel := public.papel_efetivo();
  v_loja uuid;
  v_cliente uuid;
  v_nome text := trim(coalesce(p ->> 'cliente_nome', ''));
  v_insta text := nullif(regexp_replace(trim(coalesce(p ->> 'instagram', '')), '^@+', ''), '');
  v_email text := lower(trim(coalesce(p ->> 'email', '')));
  v_servico text := coalesce(nullif(p ->> 'servico', ''), 'certificado');
  v_pagamento text := coalesce(nullif(p ->> 'pagamento', ''), 'pix');
  v_valor numeric;
  s public.solicitacoes;
begin
  if v_papel is null then
    raise exception 'Sem permissão para criar solicitações.' using errcode = '42501';
  end if;
  if length(v_nome) = 0 then raise exception 'Informe o nome do cliente.' using errcode = '22023'; end if;
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Informe um e-mail válido para receber o certificado.' using errcode = '22023';
  end if;
  if v_insta is not null and v_insta !~ '^[A-Za-z0-9._]{1,30}$' then
    raise exception 'Confira o @ do Instagram: só letras, números, ponto e traço baixo.' using errcode = '22023';
  end if;
  if v_papel <> 'loja' and v_insta is null then
    raise exception 'Informe o @ do Instagram do cliente.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p ->> 'marca', ''))) = 0 then raise exception 'Informe a marca.' using errcode = '22023'; end if;
  if v_servico not in ('certificado', 'perfume') then raise exception 'Serviço inválido.' using errcode = '22023'; end if;
  if v_pagamento not in ('pix', 'coins') then raise exception 'Forma de pagamento inválida.' using errcode = '22023'; end if;

  if v_papel = 'loja' then
    v_loja := public.minha_loja();
  else
    v_loja := nullif(p ->> 'loja_id', '')::uuid;
    if v_loja is not null and not exists (select 1 from public.clientes where id = v_loja and tipo = 'loja') then
      raise exception 'Loja parceira não encontrada.' using errcode = '22023';
    end if;
    -- Cadastro do cliente, juntando repetidos pelo @ do Instagram
    select id into v_cliente from public.clientes
    where instagram_norm = lower(v_insta) and tipo = 'cliente';
    if v_cliente is null then
      insert into public.clientes (tipo, nome, instagram, email) values ('cliente', v_nome, v_insta, v_email)
      returning id into v_cliente;
    else
      update public.clientes set email = coalesce(email, v_email) where id = v_cliente;
    end if;
  end if;

  select coalesce((precos ->> v_servico)::numeric, 0) into v_valor from public.regras where id = 1;

  insert into public.solicitacoes (cliente_id, loja_id, cliente_nome, instagram, email, marca, modelo, categoria,
    servico, valor, pagamento, observacoes, origem, estado, criado_por)
  values (v_cliente, v_loja, v_nome, v_insta, v_email, trim(p ->> 'marca'), trim(coalesce(p ->> 'modelo', '')),
    trim(coalesce(p ->> 'categoria', '')), v_servico, v_valor, v_pagamento,
    left(trim(coalesce(p ->> 'observacoes', '')), 1000),
    case when v_papel = 'loja' then 'loja' else 'equipe' end, 'recebida', auth.uid())
  returning * into s;

  perform public.evento(s.id, 'criada', case when v_papel = 'loja' then 'Enviada pela loja parceira.' else 'Cadastrada pela equipe.' end);
  if v_papel = 'loja' then
    perform public.avisar(array['admin', 'atendimento']::public.papel[], 'Nova solicitação de loja',
      public.titulo_sol(s) || ' · ' || (select nome from public.clientes where id = v_loja), '#/fila?id=' || s.id);
  end if;
  -- Pagamento já confirmado na hora do cadastro (só administrador e atendimento)
  if coalesce((p ->> 'pago')::boolean, false) and v_papel in ('admin', 'atendimento') then
    update public.solicitacoes set pago_em = now(), pago_por = auth.uid() where id = s.id;
    perform public.evento(s.id, 'pagamento', case when v_pagamento = 'coins' then 'Legitt Coins confirmadas.' else 'Pix confirmado.' end);
  end if;
  select * into s from public.solicitacoes where id = s.id;
  return s;
end $$;
revoke all on function public.criar_solicitacao(jsonb) from public, anon;
grant execute on function public.criar_solicitacao(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Fotos: o arquivo sobe para o armazenamento e depois é registrado aqui
-- ---------------------------------------------------------------------------
create or replace function public.adicionar_foto(
  p_sol uuid, p_caminho text, p_rotulo text, p_largura int, p_altura int, p_nitidez real, p_ok boolean
) returns public.solicitacao_fotos
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
  f public.solicitacao_fotos;
begin
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.id is null or not public.ve_solicitacao(p_sol) then
    raise exception 'Solicitação não encontrada.' using errcode = '42501';
  end if;
  if s.estado not in ('recebida', 'na_fila', 'em_analise', 'aguardando_cliente') then
    raise exception 'Esta solicitação não recebe mais fotos.' using errcode = '55000';
  end if;
  if public.papel_efetivo() = 'loja' and s.estado not in ('recebida', 'aguardando_cliente') then
    raise exception 'Fotos novas só quando a Legitt pedir.' using errcode = '55000';
  end if;
  if p_caminho !~ ('^' || p_sol || '/[0-9a-f-]{36}\.jpg$') or not exists (
       select 1 from storage.objects o where o.bucket_id = 'fotos' and o.name = p_caminho and o.owner_id = auth.uid()::text) then
    raise exception 'A foto não chegou ao portal. Tente enviar de novo.' using errcode = '22023';
  end if;
  insert into public.solicitacao_fotos (solicitacao_id, caminho, rotulo, largura, altura, nitidez, ok)
  values (p_sol, p_caminho, left(coalesce(p_rotulo, ''), 80), greatest(p_largura, 0), greatest(p_altura, 0),
          greatest(coalesce(p_nitidez, 0), 0), coalesce(p_ok, true))
  returning * into f;
  perform public.evento(p_sol, 'foto', coalesce(nullif(p_rotulo, ''), 'Foto extra') || case when p_ok then '' else ' (não passou na conferência)' end);
  update public.solicitacoes set atualizado_em = now() where id = p_sol;
  perform public.tentar_liberar(p_sol);
  return f;
end $$;
revoke all on function public.adicionar_foto(uuid, text, text, int, int, real, boolean) from public, anon;
grant execute on function public.adicionar_foto(uuid, text, text, int, int, real, boolean) to authenticated;

create or replace function public.remover_foto(p_foto uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  f public.solicitacao_fotos;
  s public.solicitacoes;
begin
  select * into f from public.solicitacao_fotos where id = p_foto;
  select * into s from public.solicitacoes where id = f.solicitacao_id for update;
  if f.id is null or not public.eh_equipe() then
    raise exception 'Só a equipe tira fotos de uma solicitação.' using errcode = '42501';
  end if;
  if s.estado not in ('recebida', 'na_fila', 'em_analise', 'aguardando_cliente') then
    raise exception 'Esta solicitação já foi encerrada.' using errcode = '55000';
  end if;
  -- o arquivo é apagado pela tela, pelo armazenamento (regra "fotos_arquivo_apagar")
  delete from public.solicitacao_fotos where id = p_foto;
  perform public.evento(s.id, 'foto_removida', coalesce(nullif(f.rotulo, ''), 'Foto extra'));
end $$;
revoke all on function public.remover_foto(uuid) from public, anon;
grant execute on function public.remover_foto(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Pagamento (administrador ou atendimento)
-- ---------------------------------------------------------------------------
create or replace function public.confirmar_pagamento(p_sol uuid) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if public.papel_efetivo() not in ('admin', 'atendimento') then
    raise exception 'Só administrador e atendimento confirmam pagamento.' using errcode = '42501';
  end if;
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.id is null then raise exception 'Solicitação não encontrada.'; end if;
  if s.pago_em is not null then return s; end if;
  if s.estado = 'cancelada' then raise exception 'Solicitação cancelada.' using errcode = '55000'; end if;
  update public.solicitacoes set pago_em = now(), pago_por = auth.uid(), atualizado_em = now() where id = p_sol;
  perform public.evento(p_sol, 'pagamento', case when s.pagamento = 'coins' then 'Legitt Coins confirmadas.' else 'Pix confirmado.' end);
  perform public.registrar('solicitacao.pagamento', '#' || s.numero, null, jsonb_build_object('forma', s.pagamento, 'valor', s.valor));
  perform public.tentar_liberar(p_sol);
  select * into s from public.solicitacoes where id = p_sol;
  return s;
end $$;
revoke all on function public.confirmar_pagamento(uuid) from public, anon;
grant execute on function public.confirmar_pagamento(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Assumir: só uma pessoa consegue, mesmo com dois toques ao mesmo tempo
-- ---------------------------------------------------------------------------
create or replace function public.assumir(p_sol uuid) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if public.papel_efetivo() not in ('admin', 'autenticador') then
    raise exception 'Só autenticadores e administradores assumem itens da fila.' using errcode = '42501';
  end if;
  update public.solicitacoes
     set estado = 'em_analise', autenticador_id = auth.uid(), assumida_em = now(), atualizado_em = now()
   where id = p_sol and estado = 'na_fila' and autenticador_id is null
  returning * into s;
  if s.id is null then
    select * into s from public.solicitacoes where id = p_sol;
    if s.autenticador_id is not null and s.autenticador_id <> auth.uid() then
      raise exception '% já assumiu este item.', public.nome_de(s.autenticador_id) using errcode = '55000';
    end if;
    if s.autenticador_id = auth.uid() then return s; end if;
    raise exception 'Este item não está livre na fila.' using errcode = '55000';
  end if;
  perform public.evento(p_sol, 'assumida', '');
  return s;
end $$;
revoke all on function public.assumir(uuid) from public, anon;
grant execute on function public.assumir(uuid) to authenticated;

-- Devolver à fila (quem assumiu ou administrador). O prazo continua correndo.
create or replace function public.devolver(p_sol uuid, p_motivo text default '') returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.id is null or s.estado <> 'em_analise' then raise exception 'Este item não está em análise.' using errcode = '55000'; end if;
  if s.autenticador_id is distinct from auth.uid() and not public.eh_admin() then
    raise exception 'Só quem assumiu ou um administrador devolve o item.' using errcode = '42501';
  end if;
  update public.solicitacoes set estado = 'na_fila', autenticador_id = null, assumida_em = null, atualizado_em = now()
  where id = p_sol returning * into s;
  perform public.evento(p_sol, 'devolvida', coalesce(p_motivo, ''));
  perform public.avisar(array['admin', 'autenticador']::public.papel[], 'Item voltou para a fila', public.titulo_sol(s), '#/fila?id=' || p_sol);
  return s;
end $$;
revoke all on function public.devolver(uuid, text) from public, anon;
grant execute on function public.devolver(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Pedir foto: o prazo para. Retomar: volta de onde parou.
-- ---------------------------------------------------------------------------
create or replace function public.pedir_fotos(p_sol uuid, p_texto text) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if not public.eh_equipe() then raise exception 'Só a equipe pede fotos.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'Diga quais fotos faltam.' using errcode = '22023'; end if;
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.id is null or s.estado not in ('recebida', 'na_fila', 'em_analise') then
    raise exception 'Não dá para pedir fotos nesta etapa.' using errcode = '55000';
  end if;
  if s.estado = 'em_analise' and s.autenticador_id is distinct from auth.uid() and not public.eh_admin() then
    raise exception 'Este item está com outra pessoa.' using errcode = '42501';
  end if;
  update public.solicitacoes set estado = 'aguardando_cliente', estado_antes_pausa = s.estado,
    pausada_em = case when s.vence_em is not null then now() end,
    pedido_fotos = left(trim(p_texto), 1000), atualizado_em = now()
  where id = p_sol returning * into s;
  perform public.evento(p_sol, 'pedido_fotos', trim(p_texto));
  return s;
end $$;
revoke all on function public.pedir_fotos(uuid, text) from public, anon;
grant execute on function public.pedir_fotos(uuid, text) to authenticated;

create or replace function public.retomar(p_sol uuid) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
  r public.regras;
  v_vence timestamptz;
begin
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.id is null or not public.ve_solicitacao(p_sol) then raise exception 'Solicitação não encontrada.' using errcode = '42501'; end if;
  if s.estado <> 'aguardando_cliente' then return s; end if;
  select * into r from public.regras where id = 1;
  v_vence := case when s.pausada_em is not null then s.vence_em + (now() - s.pausada_em) end;
  update public.solicitacoes set
    estado = coalesce(s.estado_antes_pausa, 'recebida'),
    vence_em = coalesce(v_vence, vence_em),
    pausada_em = null, estado_antes_pausa = null, atualizado_em = now(),
    avisou_perto = case when v_vence is null then avisou_perto else v_vence - now() <= make_interval(mins => r.aviso_minutos) end,
    avisou_atraso = case when v_vence is null then avisou_atraso else v_vence < now() end
  where id = p_sol returning * into s;
  perform public.evento(p_sol, 'retomada', case when public.papel_efetivo() = 'loja' then 'A loja enviou as fotos pedidas.' else 'Fotos recebidas.' end);
  if s.autenticador_id is not null then
    perform public.avisar(null, 'Fotos recebidas', public.titulo_sol(s), '#/fila?id=' || p_sol, s.autenticador_id);
  elsif s.estado = 'na_fila' then
    perform public.avisar(array['admin', 'autenticador']::public.papel[], 'Item voltou para a fila', public.titulo_sol(s), '#/fila?id=' || p_sol);
  end if;
  perform public.tentar_liberar(p_sol);
  select * into s from public.solicitacoes where id = p_sol;
  return s;
end $$;
revoke all on function public.retomar(uuid) from public, anon;
grant execute on function public.retomar(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Prioridade (só administrador, com motivo) e cancelamento (com motivo)
-- ---------------------------------------------------------------------------
create or replace function public.priorizar(p_sol uuid, p_prioridade int, p_motivo text) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if not public.eh_admin() then raise exception 'Só administradores mudam a prioridade.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo.' using errcode = '22023'; end if;
  if p_prioridade not between -9 and 9 then raise exception 'Prioridade de -9 a 9.' using errcode = '22023'; end if;
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.id is null then raise exception 'Solicitação não encontrada.'; end if;
  update public.solicitacoes set prioridade = p_prioridade, atualizado_em = now() where id = p_sol;
  perform public.evento(p_sol, 'prioridade', 'Prioridade ' || s.prioridade || ' → ' || p_prioridade || ': ' || trim(p_motivo));
  perform public.registrar('solicitacao.prioridade', '#' || s.numero, jsonb_build_object('prioridade', s.prioridade),
    jsonb_build_object('prioridade', p_prioridade), trim(p_motivo));
  select * into s from public.solicitacoes where id = p_sol;
  return s;
end $$;
revoke all on function public.priorizar(uuid, int, text) from public, anon;
grant execute on function public.priorizar(uuid, int, text) to authenticated;

create or replace function public.cancelar_solicitacao(p_sol uuid, p_motivo text) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if public.papel_efetivo() not in ('admin', 'atendimento') then
    raise exception 'Só administrador e atendimento cancelam.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo do cancelamento.' using errcode = '22023'; end if;
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.id is null or s.estado in ('emitida', 'entregue', 'cancelada') then
    raise exception 'Esta solicitação não pode mais ser cancelada.' using errcode = '55000';
  end if;
  update public.solicitacoes set estado = 'cancelada', motivo_cancelamento = trim(p_motivo), pausada_em = null, atualizado_em = now()
  where id = p_sol returning * into s;
  perform public.evento(p_sol, 'cancelada', trim(p_motivo));
  perform public.registrar('solicitacao.cancelar', '#' || s.numero, null, null, trim(p_motivo));
  return s;
end $$;
revoke all on function public.cancelar_solicitacao(uuid, text) from public, anon;
grant execute on function public.cancelar_solicitacao(uuid, text) to authenticated;

-- Observação interna (só a equipe vê) e conferência salva por quem analisa
create or replace function public.anotar(p_sol uuid, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_equipe() then raise exception 'Só a equipe escreve observações.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'Escreva a observação.' using errcode = '22023'; end if;
  if not exists (select 1 from public.solicitacoes where id = p_sol) then raise exception 'Solicitação não encontrada.'; end if;
  perform public.evento(p_sol, 'nota', left(trim(p_texto), 1000));
end $$;
revoke all on function public.anotar(uuid, text) from public, anon;
grant execute on function public.anotar(uuid, text) to authenticated;

create or replace function public.salvar_conferencia(p_sol uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  select * into s from public.solicitacoes where id = p_sol for update;
  if s.id is null or s.estado <> 'em_analise' then raise exception 'O item precisa estar em análise.' using errcode = '55000'; end if;
  if s.autenticador_id is distinct from auth.uid() and not public.eh_admin() then
    raise exception 'Este item está com outra pessoa.' using errcode = '42501';
  end if;
  if jsonb_typeof(p) <> 'object' or length(p::text) > 4000 then raise exception 'Conferência inválida.' using errcode = '22023'; end if;
  update public.solicitacoes set conferencia = p, atualizado_em = now() where id = p_sol;
end $$;
revoke all on function public.salvar_conferencia(uuid, jsonb) from public, anon;
grant execute on function public.salvar_conferencia(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Emitir a partir da solicitação: certificado e solicitação mudam juntos.
-- Se qualquer parte falhar, nada fica pela metade (é uma transação só).
-- ---------------------------------------------------------------------------
alter function public.emitir_certificado(jsonb) rename to emitir_certificado_base;
revoke all on function public.emitir_certificado_base(jsonb) from public, anon, authenticated;

create or replace function public.emitir_certificado(p jsonb) returns public.certificados
language plpgsql security definer set search_path = '' as $$
declare
  v_sol uuid := nullif(p ->> 'solicitacao_id', '')::uuid;
  s public.solicitacoes;
  c public.certificados;
begin
  if v_sol is null then
    return public.emitir_certificado_base(p);
  end if;
  select * into s from public.solicitacoes where id = v_sol for update;
  if s.id is null then raise exception 'Solicitação não encontrada.' using errcode = '22023'; end if;
  if s.estado <> 'em_analise' then
    raise exception 'A solicitação #% não está em análise (agora: %).', s.numero, s.estado using errcode = '55000';
  end if;
  if s.autenticador_id is distinct from auth.uid() and not public.eh_admin() then
    raise exception 'Este item está com outra pessoa.' using errcode = '42501';
  end if;
  c := public.emitir_certificado_base(p
        || jsonb_build_object('loja_id', coalesce(s.loja_id::text, nullif(p ->> 'loja_id', '')))
        || jsonb_build_object('email_cliente', coalesce(nullif(p ->> 'email_cliente', ''), s.email)));
  update public.solicitacoes set estado = 'emitida', certificado_id = c.id, emitida_em = now(), atualizado_em = now()
  where id = v_sol;
  perform public.evento(v_sol, 'emitida', c.id || case when c.veredito = 'autentico' then ' · autêntico' else ' · não autêntico' end);
  return c;
end $$;
revoke all on function public.emitir_certificado(jsonb) from public, anon;
grant execute on function public.emitir_certificado(jsonb) to authenticated;

-- Entregue quando o Gmail aceita a mensagem (chamada pela função de servidor)
create or replace function public.marcar_entregue(p_cert text, p_para text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_sol uuid;
begin
  update public.solicitacoes set estado = 'entregue', entregue_em = now(), atualizado_em = now()
  where certificado_id = p_cert and estado = 'emitida'
  returning id into v_sol;
  if v_sol is not null then
    insert into public.solicitacao_eventos (solicitacao_id, quem, quem_nome, tipo, texto)
    values (v_sol, null, 'sistema', 'entregue', 'E-mail aceito pelo Gmail para ' || coalesce(p_para, ''));
  end if;
end $$;
revoke all on function public.marcar_entregue(text, text) from public, anon, authenticated;
grant execute on function public.marcar_entregue(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Prazo: a cada minuto o servidor avisa quem falta 10 minutos e quem atrasou
-- ---------------------------------------------------------------------------
create or replace function public.verificar_prazos() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r public.regras;
  s public.solicitacoes;
  n int := 0;
begin
  select * into r from public.regras where id = 1;
  for s in
    select * from public.solicitacoes
    where estado in ('na_fila', 'em_analise') and vence_em is not null
      and ((not avisou_perto and vence_em - now() <= make_interval(mins => r.aviso_minutos))
        or (not avisou_atraso and vence_em < now()))
    for update skip locked
  loop
    if s.vence_em < now() then
      update public.solicitacoes set avisou_perto = true, avisou_atraso = true where id = s.id;
      if s.autenticador_id is not null then
        -- quem está com o item e os administradores (sem repetir para quem é as duas coisas)
        perform public.avisar(null, 'Prazo vencido', public.titulo_sol(s), '#/fila?id=' || s.id, s.autenticador_id);
        insert into public.avisos (usuario_id, titulo, texto, link)
        select p.id, 'Prazo vencido', public.titulo_sol(s) || ' · com ' || public.nome_de(s.autenticador_id), '#/fila?id=' || s.id
        from public.perfis p where p.ativo and p.papel = 'admin' and p.id <> s.autenticador_id;
      else
        perform public.avisar(array['admin', 'autenticador']::public.papel[], 'Prazo vencido', public.titulo_sol(s) || ' · ainda sem autenticador', '#/fila?id=' || s.id);
      end if;
    else
      update public.solicitacoes set avisou_perto = true where id = s.id;
      if s.autenticador_id is not null then
        perform public.avisar(null, 'Faltam ' || r.aviso_minutos || ' minutos', public.titulo_sol(s), '#/fila?id=' || s.id, s.autenticador_id);
      else
        perform public.avisar(array['admin', 'autenticador']::public.papel[], 'Faltam ' || r.aviso_minutos || ' minutos', public.titulo_sol(s) || ' ainda sem autenticador', '#/fila?id=' || s.id);
      end if;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.verificar_prazos() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('legitt-prazos', '* * * * *', 'select public.verificar_prazos()');

-- ---------------------------------------------------------------------------
-- Fotos no armazenamento privado: comprimidas no aparelho, sem localização
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

-- Ver: quem vê a solicitação vê as fotos
create policy fotos_arquivo_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and public.ve_solicitacao(nullif(split_part(name, '/', 1), '')::uuid));

-- Enviar: só na pasta de uma solicitação aberta que a pessoa pode ver (loja: só quando a Legitt pedir)
create policy fotos_arquivo_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and exists (
      select 1 from public.solicitacoes s
      where s.id = split_part(name, '/', 1)::uuid
        and (public.eh_equipe() and s.estado in ('recebida', 'na_fila', 'em_analise', 'aguardando_cliente')
          or (s.loja_id is not null and s.loja_id = public.minha_loja() and s.estado in ('recebida', 'aguardando_cliente')))));

-- Apagar: só a equipe, e só arquivo que não está mais registrado em nenhuma solicitação
create policy fotos_arquivo_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and public.eh_equipe()
    and not exists (select 1 from public.solicitacao_fotos f where f.caminho = name));

-- ---------------------------------------------------------------------------
-- Tempo real: a fila e o sino se atualizam sozinhos (as regras de linha valem)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.solicitacoes, public.avisos, public.solicitacao_fotos, public.solicitacao_eventos;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Entrega por e-mail: nunca mandar duas vezes sem querer
-- Antes de enviar, a função de servidor "reserva" o envio. Duas chamadas ao
-- mesmo tempo: só uma consegue. Já enviado: só manda de novo se pedirem "Reenviar".
-- ---------------------------------------------------------------------------
alter table public.solicitacoes add column if not exists envio_erro text;
alter table public.solicitacoes add column if not exists envio_erro_em timestamptz;

create table public.envios (
  certificado_id text primary key references public.certificados(id),
  reservado_em   timestamptz,
  concluido_em   timestamptz
);
alter table public.envios enable row level security;   -- ninguém de fora lê; só o servidor
revoke all on public.envios from anon, authenticated;

create or replace function public.reservar_envio(p_cert text, p_reenviar boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_enviado timestamptz;
  v_ok text;
begin
  select enviado_em into v_enviado from public.certificados where id = p_cert;
  if not found then return 'sem_certificado'; end if;
  insert into public.envios (certificado_id) values (p_cert) on conflict do nothing;
  -- a linha fica presa até o fim desta transação: duas chamadas não passam juntas
  perform 1 from public.envios where certificado_id = p_cert for update;
  if v_enviado is not null and not p_reenviar then return 'ja_enviado'; end if;
  update public.envios set reservado_em = now(), concluido_em = null
  where certificado_id = p_cert and (reservado_em is null or concluido_em is not null or reservado_em < now() - interval '3 minutes')
  returning 'ok' into v_ok;
  return coalesce(v_ok, 'em_andamento');
end $$;

create or replace function public.concluir_envio(p_cert text, p_ok boolean, p_erro text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if p_ok then
    update public.envios set concluido_em = now() where certificado_id = p_cert;
    update public.solicitacoes set envio_erro = null, envio_erro_em = null where certificado_id = p_cert;
  else
    update public.envios set reservado_em = null where certificado_id = p_cert;
    update public.solicitacoes set envio_erro = left(coalesce(p_erro, 'Falha no envio'), 300), envio_erro_em = now(), atualizado_em = now()
    where certificado_id = p_cert and estado = 'emitida'
    returning * into s;
    if s.id is not null then
      insert into public.solicitacao_eventos (solicitacao_id, quem, quem_nome, tipo, texto)
      values (s.id, null, 'sistema', 'envio_falhou', left(coalesce(p_erro, ''), 300));
      perform public.avisar(array['admin', 'atendimento']::public.papel[], 'E-mail não enviado', public.titulo_sol(s) || ' · use "Reenviar"', '#/fila?id=' || s.id);
    end if;
  end if;
end $$;

/** Texto do e-mail de entrega: nome do cliente da solicitação ligada (ou o titular). */
create or replace function public.dados_entrega(p_cert text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'assunto', r.email_assunto, 'mensagem', r.email_mensagem,
    'cliente', coalesce(nullif(s.cliente_nome, ''), c.titular, ''),
    'enviado_em', c.enviado_em, 'enviado_para', c.enviado_para)
  from public.certificados c
  cross join public.regras r
  left join public.solicitacoes s on s.certificado_id = c.id
  where c.id = p_cert and r.id = 1
$$;

revoke all on function public.reservar_envio(text, boolean) from public, anon, authenticated;
revoke all on function public.concluir_envio(text, boolean, text) from public, anon, authenticated;
revoke all on function public.dados_entrega(text) from public, anon, authenticated;
grant execute on function public.reservar_envio(text, boolean) to service_role;
grant execute on function public.concluir_envio(text, boolean, text) to service_role;
grant execute on function public.dados_entrega(text) to service_role;

-- Administração muda a mensagem e o assunto (fica no registro)
create or replace function public.mudar_mensagem_entrega(p_assunto text, p_mensagem text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.regras;
begin
  if not public.eh_admin() then raise exception 'Só administradores mudam a mensagem.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_assunto, ''))) < 3 or length(trim(coalesce(p_mensagem, ''))) < 3 then
    raise exception 'Escreva o assunto e a mensagem.' using errcode = '22023';
  end if;
  select * into r from public.regras where id = 1;
  update public.regras set email_assunto = left(trim(p_assunto), 150), email_mensagem = left(trim(p_mensagem), 2000), atualizado_em = now() where id = 1;
  perform public.registrar('regras.mensagem_entrega', 'e-mail de entrega',
    jsonb_build_object('assunto', r.email_assunto, 'mensagem', r.email_mensagem),
    jsonb_build_object('assunto', left(trim(p_assunto), 150), 'mensagem', left(trim(p_mensagem), 2000)), '', auth.uid());
end $$;
revoke all on function public.mudar_mensagem_entrega(text, text) from public, anon;
grant execute on function public.mudar_mensagem_entrega(text, text) to authenticated;
