-- ============================================================================
-- Revisão do painel: correções encontradas na conferência geral.
-- Pode ser aplicada mais de uma vez sem duplicar nada.
-- ============================================================================

-- 1) Conta desativada ou sem função não passa mais por estas três ações
create or replace function public.confirmar_pagamento(p_sol uuid) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if coalesce(public.papel_efetivo() not in ('admin', 'atendimento'), true) then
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
create or replace function public.assumir(p_sol uuid) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if coalesce(public.papel_efetivo() not in ('admin', 'autenticador'), true) then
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
create or replace function public.cancelar_solicitacao(p_sol uuid, p_motivo text) returns public.solicitacoes
language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes;
begin
  if coalesce(public.papel_efetivo() not in ('admin', 'atendimento'), true) then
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

-- 2) A loja parceira não vê prioridade, devolução nem observação interna
drop policy if exists eventos_ver on public.solicitacao_eventos;
create policy eventos_ver on public.solicitacao_eventos for select to authenticated
  using (public.eh_equipe() or (tipo not in ('nota', 'prioridade', 'devolvida', 'envio_falhou') and public.ve_solicitacao(solicitacao_id)));

-- 3) A loja parceira é avisada no sino
create or replace function public.avisar_loja(p_sol public.solicitacoes, p_titulo text, p_texto text) returns void
language sql security definer set search_path = '' as $$
  insert into public.avisos (usuario_id, titulo, texto, link)
  select p.id, p_titulo, coalesce(p_texto, ''), '#/dashboard?solicitacao=' || p_sol.id
  from public.perfis p where p.ativo and p.papel = 'loja' and p_sol.loja_id is not null and p.loja_id = p_sol.loja_id
$$;
revoke all on function public.avisar_loja(public.solicitacoes, text, text) from public, anon, authenticated;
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
  perform public.avisar_loja(s, 'Faltam fotos', public.titulo_sol(s) || ' · ' || left(trim(p_texto), 200));
  return s;
end $$;

-- 4) A loja só retoma o prazo depois de mandar alguma foto nova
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
  if public.papel_efetivo() = 'loja' and not exists (
    select 1 from public.solicitacao_fotos f where f.solicitacao_id = p_sol and f.criado_em >
      coalesce((select max(e.quando) from public.solicitacao_eventos e where e.solicitacao_id = p_sol and e.tipo = 'pedido_fotos'), '-infinity')) then
    raise exception 'Envie as fotos pedidas antes de avisar.' using errcode = '22023';
  end if;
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

-- 5) Achar o cadastro certo do cliente
-- · e-mail de um cadastro que já foi juntado continua levando à pessoa certa
-- · com loja parceira, o e-mail costuma ser o da loja: aí o nome também precisa bater
create or replace function public.cliente_do_pedido(p_nome text, p_email text, p_loja uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_nome text := left(regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g'), 120);
  v_norm text := public.nome_norm(v_nome);
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_id uuid;
begin
  if v_nome = '' then return null; end if;
  perform pg_advisory_xact_lock(hashtext('legitt.crm'));
  if v_email is not null then
    select c.id into v_id from public.clientes c
    where c.tipo = 'cliente'
      and (lower(c.email) = v_email or exists (select 1 from public.certificados x where x.cliente_id = c.id and lower(x.email_cliente) = v_email))
      and (p_loja is null or public.nome_norm(c.nome) = v_norm
        or exists (select 1 from public.certificados x where x.cliente_id = c.id and public.nome_norm(x.titular) = v_norm))
    order by (public.nome_norm(c.nome) = v_norm) desc, (lower(c.email) = v_email) desc nulls last, c.criado_em limit 1;
    if v_id is not null then return v_id; end if;
  end if;
  select c.id into v_id from public.clientes c
  where (c.email is null or v_email is null)
    and (public.nome_norm(c.nome) = v_norm
      or exists (select 1 from public.certificados x where x.cliente_id = c.id and public.nome_norm(x.titular) = v_norm))
  order by (public.nome_norm(c.nome) = v_norm) desc, c.criado_em limit 1;
  if v_id is null then
    insert into public.clientes (tipo, nome, email) values ('cliente', v_nome, v_email) returning id into v_id;
  elsif v_email is not null then
    update public.clientes set email = v_email where id = v_id and email is null and tipo = 'cliente';
  end if;
  return v_id;
end $$;
revoke all on function public.cliente_do_pedido(text, text, uuid) from public, anon, authenticated;

create or replace function public.certificado_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.origem = 'portal' then
    new.validade := null;
    new.dados := new.dados || jsonb_build_object('validade', '');
    -- vindo de uma solicitação: o valor e o cliente dela (ver emitir_certificado)
    new.valor := coalesce(new.valor, nullif(current_setting('legitt.valor', true), '')::numeric);
    new.cliente_id := coalesce(new.cliente_id, nullif(current_setting('legitt.cliente', true), '')::uuid);
    if new.valor is null then
      select (r.precos ->> case when new.categoria = 'Perfume' then 'perfume' else 'certificado' end)::numeric
      into new.valor from public.regras r where r.id = 1;
    end if;
  end if;
  if new.cliente_id is null then
    new.cliente_id := public.cliente_do_pedido(new.titular, new.email_cliente, new.loja_id);
  end if;
  return new;
end $$;
revoke all on function public.certificado_preparar() from public, anon, authenticated;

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
    -- Cadastro do cliente, juntando repetidos pelo @ (se houver) ou pelo e-mail
    if v_insta is not null then
      select id into v_cliente from public.clientes
      where instagram_norm = lower(v_insta) and tipo = 'cliente';
    else
      select id into v_cliente from public.clientes
      where lower(email) = v_email and tipo = 'cliente'
        and (v_loja is null or public.nome_norm(nome) = public.nome_norm(v_nome))
      order by (public.nome_norm(nome) = public.nome_norm(v_nome)) desc, criado_em limit 1;
    end if;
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

-- 6) Repetir o mesmo pedido de emissão (internet caiu na resposta) devolve o
--    certificado que já saiu, em vez de emitir outro
create table if not exists public.emissoes (
  pedido         uuid primary key,
  quem           uuid not null,
  certificado_id text not null references public.certificados (id),
  criado_em      timestamptz not null default now()
);
alter table public.emissoes enable row level security;
revoke all on public.emissoes from public, anon, authenticated;

create or replace function public.emitir_certificado(p jsonb) returns public.certificados
language plpgsql security definer set search_path = '' as $$
declare
  v_pedido uuid := nullif(p ->> 'pedido_id', '')::uuid;
  v_sol uuid := nullif(p ->> 'solicitacao_id', '')::uuid;
  s public.solicitacoes;
  c public.certificados;
begin
  if v_pedido is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_pedido::text, 0));
    select x.* into c from public.emissoes m join public.certificados x on x.id = m.certificado_id
    where m.pedido = v_pedido and m.quem = auth.uid() and public.eh_equipe();
    if c.id is not null then return c; end if;
  end if;
  if v_sol is null then
    c := public.emitir_certificado_base(p);
    if v_pedido is not null then
      insert into public.emissoes (pedido, quem, certificado_id) values (v_pedido, auth.uid(), c.id);
    end if;
    return c;
  end if;
  select * into s from public.solicitacoes where id = v_sol for update;
  if s.id is null then raise exception 'Solicitação não encontrada.' using errcode = '22023'; end if;
  if s.estado <> 'em_analise' then
    raise exception 'A solicitação #% não está em análise (agora: %).', s.numero, s.estado using errcode = '55000';
  end if;
  if s.autenticador_id is distinct from auth.uid() and not public.eh_admin() then
    raise exception 'Este item está com outra pessoa.' using errcode = '42501';
  end if;
  perform set_config('legitt.cliente', coalesce(s.cliente_id::text, ''), true), set_config('legitt.valor', coalesce(s.valor::text, ''), true);
  c := public.emitir_certificado_base(p
        || jsonb_build_object('loja_id', coalesce(s.loja_id::text, nullif(p ->> 'loja_id', '')))
        || jsonb_build_object('email_cliente', coalesce(nullif(p ->> 'email_cliente', ''), s.email)));
  perform set_config('legitt.cliente', '', true), set_config('legitt.valor', '', true);
  update public.solicitacoes set estado = 'emitida', certificado_id = c.id, emitida_em = now(), atualizado_em = now()
  where id = v_sol;
  perform public.evento(v_sol, 'emitida', c.id || case when c.veredito = 'autentico' then ' · autêntico' else ' · não autêntico' end);
  select * into s from public.solicitacoes where id = v_sol;
  perform public.avisar_loja(s, 'Certificado pronto', public.titulo_sol(s) || ' · ' || c.id);
  if v_pedido is not null then
    insert into public.emissoes (pedido, quem, certificado_id) values (v_pedido, auth.uid(), c.id);
  end if;
  return c;
end $$;

-- 7) O e-mail corrigido na hora do envio fica guardado
create or replace function public.marcar_enviado(p_cert text, p_para text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_para text := lower(trim(coalesce(p_para, '')));
  v_sol uuid;
  v_cliente uuid;
begin
  if not public.eh_equipe() then
    raise exception 'Só a equipe marca o envio.' using errcode = '42501';
  end if;
  if v_para !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Confira o e-mail do cliente.' using errcode = '22023';
  end if;
  update public.certificados set enviado_em = now(), enviado_para = v_para, email_cliente = v_para
  where id = p_cert returning cliente_id into v_cliente;
  if not found then raise exception 'Certificado não encontrado.' using errcode = '22023'; end if;
  update public.clientes set email = v_para where id = v_cliente and tipo = 'cliente' and email is null;
  update public.solicitacoes set estado = 'entregue', entregue_em = now(), envio_erro = null, envio_erro_em = null, atualizado_em = now()
  where certificado_id = p_cert and estado = 'emitida' returning id into v_sol;
  if v_sol is not null then
    perform public.evento(v_sol, 'entregue', 'Enviado à mão para ' || v_para);
  end if;
  perform public.registrar('certificado.enviar', p_cert, null, jsonb_build_object('para', v_para, 'manual', true));
end $$;

-- 8) Importação: um registro com defeito é apontado na conferência e não derruba os outros
create or replace function public.importar_certificados(p_lista jsonb, p_simular boolean default true)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c jsonb;
  v_id text;
  v_novos text[] := '{}';
  v_existentes text[] := '{}';
  v_invalidos jsonb := '[]'::jsonb;
  v_veredito text;
  v_codigo text;
  v_emissao date;
  v_validade date;
  v_versao int;
begin
  if not public.eh_admin() then
    raise exception 'Só administradores importam certificados.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_lista) <> 'array' then
    raise exception 'Lista de certificados inválida.' using errcode = '22023';
  end if;

  for c in select * from jsonb_array_elements(p_lista) loop
    v_id := trim(coalesce(c ->> 'id', ''));
    v_veredito := coalesce(nullif(c ->> 'veredito', ''), 'autentico');
    begin
      if v_id !~ '^[A-Za-z0-9._-]{3,40}$' then
        raise exception 'número inválido';
      end if;
      if v_veredito not in ('autentico', 'inautentico') then
        raise exception 'parecer desconhecido';
      end if;
      v_emissao := coalesce(nullif(c ->> 'emissao', ''), (now() at time zone 'America/Sao_Paulo')::date::text)::date;
      v_validade := nullif(c ->> 'validade', '')::date;
      -- O código é o que já foi impresso: o guardado (certificado antigo) ou o da assinatura
      v_codigo := case
        when v_veredito = 'inautentico' then null
        when nullif(c ->> 'codigo', '') is not null then upper(c ->> 'codigo')
        when nullif(c ->> 'sig', '') is not null then public.codigo_da_assinatura(decode(c ->> 'sig', 'hex'))
      end;
      v_versao := coalesce(nullif(c ->> 'versao', '')::int, 1);
    exception when others then
      v_invalidos := v_invalidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm);
      continue;
    end;

    if exists (select 1 from public.certificados x where x.id = v_id) or v_id = any (v_novos) then
      v_existentes := v_existentes || v_id;
      continue;
    end if;

    if not p_simular then
      insert into public.certificados (id, versao, veredito, marca, modelo, categoria, titular, autenticador,
        emissao, validade, codigo, sig, cifra, dados, origem, emitido_por)
      values (v_id, v_versao, v_veredito, coalesce(c ->> 'marca', ''), coalesce(c ->> 'modelo', ''),
        coalesce(c ->> 'categoria', ''), coalesce(c ->> 'titular', ''), coalesce(c ->> 'autenticador', ''),
        v_emissao, v_validade, v_codigo,
        nullif(c ->> 'sig', ''), nullif(c ->> 'cifra', ''),
        (c - array['fotos', 'imagemOriginal', 'sig', 'cifra']), 'importado', null);
    end if;
    v_novos := v_novos || v_id;
  end loop;

  if not p_simular and cardinality(v_novos) > 0 then
    perform public.registrar('certificado.importar', cardinality(v_novos) || ' certificado(s)', null,
      jsonb_build_object('novos', to_jsonb(v_novos), 'ja_existiam', cardinality(v_existentes)));
  end if;
  return jsonb_build_object('novos', to_jsonb(v_novos), 'existentes', to_jsonb(v_existentes), 'invalidos', v_invalidos);
end $$;
