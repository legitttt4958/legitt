-- O @ do Instagram deixa de ser obrigatório na solicitação.
-- Sem ele, o cadastro repetido é reconhecido pelo e-mail.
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
      where lower(email) = v_email and tipo = 'cliente' order by criado_em limit 1;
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
revoke all on function public.criar_solicitacao(jsonb) from public, anon;
grant execute on function public.criar_solicitacao(jsonb) to authenticated;
