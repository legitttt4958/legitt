-- ============================================================================
-- Site público: conferir certificado e pedir autenticação, sem conta.
-- O visitante não lê nenhuma tabela: só chama as funções abaixo, que devolvem
-- o mínimo. Pode ser aplicada mais de uma vez sem duplicar nada.
-- ============================================================================

-- Consultas feitas no site (sem guardar quem consultou)
create table if not exists public.consultas (
  id              bigint generated always as identity primary key,
  quando          timestamptz not null default now(),
  numero          text not null,
  certificado_id  text references public.certificados (id) on delete cascade,
  resultado       text not null check (resultado in ('verdadeiro', 'nao_autentico', 'sem_codigo', 'codigo_errado', 'nao_encontrado'))
);
create index if not exists consultas_quando on public.consultas (quando desc);
alter table public.consultas enable row level security;
revoke all on public.consultas from public, anon, authenticated;
grant select on public.consultas to authenticated;
grant select, insert, update, delete on public.consultas to service_role;
drop policy if exists consultas_ver on public.consultas;
create policy consultas_ver on public.consultas for select to authenticated using (public.eh_equipe());

create index if not exists certificados_numero_maiusculo on public.certificados (upper(id));

-- "Maria Souza" -> "M**** S****": confirma para quem conhece, sem expor
create or replace function public.nome_escondido(p text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(upper(left(x, 1)) || '****', ' ' order by n), '')
  from regexp_split_to_table(trim(coalesce(p, '')), '\s+') with ordinality t(x, n) where x <> ''
$$;
revoke all on function public.nome_escondido(text) from public, anon, authenticated;

create or replace function public.verificar_certificado(p_numero text, p_codigo text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_numero text := upper(left(regexp_replace(coalesce(p_numero, ''), '\s', '', 'g'), 40));
  v_codigo text := upper(left(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'), 40));
  c public.certificados;
  v_res text;
begin
  if v_numero = '' then raise exception 'Informe o número do certificado.' using errcode = '22023'; end if;
  select * into c from public.certificados where upper(id) = v_numero limit 1;
  v_res := case
    when c.id is null then 'nao_encontrado'
    -- "não autêntico" não leva código: o número basta para desmentir uma montagem
    when c.veredito = 'inautentico' then 'nao_autentico'
    when coalesce(c.codigo, '') = '' then 'sem_codigo'
    when upper(regexp_replace(c.codigo, '[^A-Za-z0-9]', '', 'g')) = v_codigo then 'verdadeiro'
    else 'codigo_errado' end;
  -- registro com teto, para uma enxurrada de consultas não encher o banco
  if (select count(*) from (select 1 from public.consultas where quando > now() - interval '1 minute' limit 60) x) < 60 then
    insert into public.consultas (numero, certificado_id, resultado) values (v_numero, c.id, v_res);
  end if;
  -- código errado e número inexistente respondem igual: não dá para descobrir números
  if v_res in ('nao_encontrado', 'codigo_errado') then return jsonb_build_object('resultado', 'nao_confere'); end if;
  if v_res = 'sem_codigo' then return jsonb_build_object('resultado', 'sem_codigo'); end if;
  return jsonb_build_object('resultado', v_res, 'numero', c.id, 'marca', c.marca, 'modelo', c.modelo, 'categoria', c.categoria,
    'emissao', c.emissao, 'validade', c.validade, 'titular', public.nome_escondido(c.titular),
    -- só diz que foi transferido: o número novo é do novo dono
    'transferido', c.veredito = 'autentico' and exists (
      select 1 from public.certificados n where n.dados ->> 'anterior' = c.id and n.id <> c.id and n.veredito = 'autentico'));
end $$;
revoke all on function public.verificar_certificado(text, text) from public;
grant execute on function public.verificar_certificado(text, text) to anon, authenticated;

-- O que o formulário precisa saber: preços e fotos pedidas
create or replace function public.regras_do_site() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('precos', precos, 'fotos', fotos, 'foto_lado_minimo', foto_lado_minimo, 'foto_nitidez_min', foto_nitidez_min,
    'prazo_minutos', prazo_minutos)
  from public.regras where id = 1
$$;
revoke all on function public.regras_do_site() from public;
grant execute on function public.regras_do_site() to anon, authenticated;

-- Pedido feito pelo cliente. O número longo (uuid) nasce no aparelho dele e é a
-- chave para acompanhar: repetir o envio devolve o mesmo pedido.
create or replace function public.pedir_autenticacao(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_nome text := left(regexp_replace(trim(coalesce(p ->> 'nome', '')), '\s+', ' ', 'g'), 120);
  v_email text := lower(left(trim(coalesce(p ->> 'email', '')), 200));
  v_marca text := left(trim(coalesce(p ->> 'marca', '')), 120);
  v_servico text := coalesce(nullif(p ->> 'servico', ''), 'certificado');
  v_categoria text := left(trim(coalesce(p ->> 'categoria', '')), 60);
  s public.solicitacoes;
begin
  begin v_id := (p ->> 'id')::uuid; exception when others then v_id := null; end;
  if v_id is null then raise exception 'Pedido inválido. Recarregue a página.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('legitt.pedido_publico'));
  select * into s from public.solicitacoes where id = v_id;
  if s.id is not null then
    if s.origem <> 'publico' then raise exception 'Pedido inválido. Recarregue a página.' using errcode = '22023'; end if;
    return public.pedido_publico(v_id);
  end if;
  if length(v_nome) < 2 then raise exception 'Informe o seu nome.' using errcode = '22023'; end if;
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Confira o seu e-mail.' using errcode = '22023'; end if;
  if v_marca = '' then raise exception 'Informe a marca.' using errcode = '22023'; end if;
  if v_servico not in ('certificado', 'perfume') then raise exception 'Serviço inválido.' using errcode = '22023'; end if;
  if v_servico = 'perfume' then v_categoria := 'Perfume'; end if;
  if v_categoria = '' then raise exception 'Escolha o tipo da peça.' using errcode = '22023'; end if;
  -- freio contra abuso
  if (select count(*) from public.solicitacoes where origem = 'publico' and email = v_email and criado_em > now() - interval '1 day') >= 10
     or (select count(*) from public.solicitacoes where origem = 'publico' and criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Recebemos muitos pedidos agora. Tente de novo mais tarde ou chame a Legitt no Instagram.' using errcode = '55000';
  end if;
  insert into public.solicitacoes (id, cliente_nome, email, marca, modelo, categoria, servico, valor, pagamento, observacoes, origem, estado)
  values (v_id, v_nome, v_email, v_marca, left(trim(coalesce(p ->> 'modelo', '')), 120), v_categoria, v_servico,
    (select coalesce((precos ->> v_servico)::numeric, 0) from public.regras where id = 1), 'pix',
    left(trim(coalesce(p ->> 'observacoes', '')), 1000), 'publico', 'recebida')
  returning * into s;
  perform public.evento(v_id, 'criada', 'Pedido feito pelo cliente no site.');
  perform public.avisar(array['admin', 'atendimento']::public.papel[], 'Novo pedido pelo site',
    public.titulo_sol(s) || ' · ' || v_nome, '#/fila?id=' || v_id);
  return public.pedido_publico(v_id);
end $$;

-- Situação do pedido, para quem tem o link dele
create or replace function public.pedido_publico(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'numero', s.numero, 'estado', s.estado, 'marca', s.marca, 'modelo', s.modelo,
    'categoria', s.categoria, 'servico', s.servico, 'valor', s.valor, 'pago', s.pago_em is not null, 'criado_em', s.criado_em,
    'pedido_fotos', case when s.estado = 'aguardando_cliente' then s.pedido_fotos else '' end,
    'faltam', case when s.estado in ('recebida', 'aguardando_cliente') then to_jsonb(public.fotos_faltando(s.id)) else '[]'::jsonb end,
    'fotos_novas', (select count(*) from public.solicitacao_fotos f where f.solicitacao_id = s.id and f.criado_em >
      coalesce((select max(e.quando) from public.solicitacao_eventos e where e.solicitacao_id = s.id and e.tipo = 'pedido_fotos'), '-infinity')))
  from public.solicitacoes s where s.id = p_id and s.origem = 'publico'
$$;

create or replace function public.pedido_aceita_foto(p_caminho text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_caminho !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$' then return false; end if;
  return exists (select 1 from public.solicitacoes s where s.id = split_part(p_caminho, '/', 1)::uuid
      and s.origem = 'publico' and s.estado in ('recebida', 'aguardando_cliente'))
    and (select count(*) from storage.objects o where o.bucket_id = 'fotos' and o.name like split_part(p_caminho, '/', 1) || '/%') < 30;
end $$;

drop policy if exists fotos_arquivo_site on storage.objects;
create policy fotos_arquivo_site on storage.objects for insert to anon
  with check (bucket_id = 'fotos' and public.pedido_aceita_foto(name));

create or replace function public.foto_do_pedido(p_id uuid, p_caminho text, p_rotulo text, p_largura int, p_altura int, p_nitidez real, p_ok boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  select * into s from public.solicitacoes where id = p_id and origem = 'publico' for update;
  if s.id is null then raise exception 'Pedido não encontrado.' using errcode = '22023'; end if;
  if exists (select 1 from public.solicitacao_fotos where caminho = p_caminho and solicitacao_id = p_id) then return; end if;
  if s.estado not in ('recebida', 'aguardando_cliente') then
    raise exception 'Este pedido já está em análise e não recebe mais fotos.' using errcode = '55000';
  end if;
  if split_part(p_caminho, '/', 1) <> p_id::text or not exists (
       select 1 from storage.objects o where o.bucket_id = 'fotos' and o.name = p_caminho) then
    raise exception 'A foto não chegou. Tente enviar de novo.' using errcode = '22023';
  end if;
  insert into public.solicitacao_fotos (solicitacao_id, caminho, rotulo, largura, altura, nitidez, ok)
  values (p_id, p_caminho, left(coalesce(p_rotulo, ''), 80), greatest(coalesce(p_largura, 0), 0), greatest(coalesce(p_altura, 0), 0),
    greatest(coalesce(p_nitidez, 0), 0), coalesce(p_ok, false));
  perform public.evento(p_id, 'foto', coalesce(nullif(left(p_rotulo, 80), ''), 'Foto extra') || case when p_ok then '' else ' (não passou na conferência)' end);
  update public.solicitacoes set atualizado_em = now() where id = p_id;
  perform public.tentar_liberar(p_id);
end $$;

-- O cliente terminou de mandar as fotos que a Legitt pediu: o prazo volta de onde parou
create or replace function public.fotos_enviadas(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
  v_vence timestamptz;
  v_aviso int;
begin
  select * into s from public.solicitacoes where id = p_id and origem = 'publico' for update;
  if s.id is null then raise exception 'Pedido não encontrado.' using errcode = '22023'; end if;
  if s.estado <> 'aguardando_cliente' then return public.pedido_publico(p_id); end if;
  if (public.pedido_publico(p_id) ->> 'fotos_novas')::int = 0 then
    raise exception 'Envie as fotos pedidas antes de avisar.' using errcode = '22023';
  end if;
  select aviso_minutos into v_aviso from public.regras where id = 1;
  v_vence := case when s.pausada_em is not null then s.vence_em + (now() - s.pausada_em) end;
  update public.solicitacoes set estado = coalesce(estado_antes_pausa, 'recebida'), vence_em = coalesce(v_vence, vence_em),
    pausada_em = null, estado_antes_pausa = null, atualizado_em = now(),
    avisou_perto = case when v_vence is null then avisou_perto else v_vence - now() <= make_interval(mins => v_aviso) end,
    avisou_atraso = case when v_vence is null then avisou_atraso else v_vence < now() end
  where id = p_id returning * into s;
  perform public.evento(p_id, 'retomada', 'O cliente enviou as fotos pedidas.');
  if s.autenticador_id is not null then
    perform public.avisar(null, 'Fotos recebidas', public.titulo_sol(s), '#/fila?id=' || p_id, s.autenticador_id);
  else
    perform public.avisar(array['admin', 'autenticador']::public.papel[], 'Fotos recebidas', public.titulo_sol(s), '#/fila?id=' || p_id);
  end if;
  perform public.tentar_liberar(p_id);
  return public.pedido_publico(p_id);
end $$;

revoke all on function public.pedir_autenticacao(jsonb), public.pedido_publico(uuid), public.pedido_aceita_foto(text),
  public.foto_do_pedido(uuid, text, text, int, int, real, boolean), public.fotos_enviadas(uuid) from public;
grant execute on function public.pedir_autenticacao(jsonb), public.pedido_publico(uuid), public.pedido_aceita_foto(text),
  public.foto_do_pedido(uuid, text, text, int, int, real, boolean), public.fotos_enviadas(uuid) to anon, authenticated;
