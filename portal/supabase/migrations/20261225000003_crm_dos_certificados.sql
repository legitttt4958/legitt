-- ============================================================================
-- CRM, Desempenho e Financeiro formados pelos certificados que já estão no painel
-- · cada certificado passa a apontar para o cadastro do cliente
-- · os certificados já guardados criam os cadastros agora; os próximos, sozinhos
-- · valor por certificado (vazio = estimado pela tabela de preços)
-- · validade sempre permanente para certificados emitidos no portal
-- Pode ser aplicado mais de uma vez sem duplicar nada.
-- ============================================================================
alter table public.certificados add column if not exists cliente_id uuid references public.clientes (id) on delete set null;
alter table public.certificados add column if not exists valor numeric(10, 2) check (valor is null or valor between 0 and 100000);
create index if not exists certificados_cliente on public.certificados (cliente_id);

-- O conteúdo do certificado continua sem poder mudar; só os dados de controle mudam.
create or replace function public.certificado_imutavel() returns trigger
language plpgsql set search_path = '' as $$
declare
  livres text[] := array['enviado_em', 'enviado_para', 'drive_url', 'email_cliente', 'cliente_id', 'valor'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Certificado emitido não pode ser apagado.';
  end if;
  if (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
    raise exception 'Certificado emitido não pode ser alterado.';
  end if;
  return new;
end $$;

-- "  JOÃO   da Silva " e "joao da silva" são a mesma pessoa
create or replace function public.nome_norm(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(lower(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')
$$;

-- Acha o cadastro (pelo e-mail; senão, pelo nome atual ou por um nome já impresso
-- em certificado dessa pessoa) ou cria um novo. E-mails diferentes não se misturam.
create or replace function public.cliente_do_certificado(p_nome text, p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_nome text := left(regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g'), 120);
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_id uuid;
begin
  if v_nome = '' then return null; end if;
  -- uma emissão por vez aqui: duas ao mesmo tempo não criam o mesmo cliente duas vezes
  perform pg_advisory_xact_lock(hashtext('legitt.crm'));
  if v_email is not null then
    select c.id into v_id from public.clientes c
    where c.tipo = 'cliente' and lower(c.email) = v_email
    order by (public.nome_norm(c.nome) = public.nome_norm(v_nome)) desc, c.criado_em limit 1;
    if v_id is not null then return v_id; end if;
  end if;
  select c.id into v_id from public.clientes c
  where (c.email is null or v_email is null)
    and (public.nome_norm(c.nome) = public.nome_norm(v_nome)
      or exists (select 1 from public.certificados x where x.cliente_id = c.id and public.nome_norm(x.titular) = public.nome_norm(v_nome)))
  order by (public.nome_norm(c.nome) = public.nome_norm(v_nome)) desc, c.criado_em limit 1;
  if v_id is null then
    insert into public.clientes (tipo, nome, email) values ('cliente', v_nome, v_email) returning id into v_id;
  elsif v_email is not null then
    update public.clientes set email = v_email where id = v_id and email is null and tipo = 'cliente';
  end if;
  return v_id;
end $$;
revoke all on function public.cliente_do_certificado(text, text) from public, anon, authenticated;

create or replace function public.certificado_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.origem = 'portal' then
    new.validade := null;
    new.dados := new.dados || jsonb_build_object('validade', '');
    if new.valor is null then
      select (r.precos ->> case when new.categoria = 'Perfume' then 'perfume' else 'certificado' end)::numeric
      into new.valor from public.regras r where r.id = 1;
    end if;
  end if;
  if new.cliente_id is null then
    new.cliente_id := public.cliente_do_certificado(new.titular, new.email_cliente);
  end if;
  return new;
end $$;
revoke all on function public.certificado_preparar() from public, anon, authenticated;
drop trigger if exists certificado_preparar on public.certificados;
create trigger certificado_preparar before insert on public.certificados
  for each row execute function public.certificado_preparar();

-- Corrigir o valor recebido (só administrador). Vazio volta a ser estimado.
create or replace function public.definir_valor(p_cert text, p_valor numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_antes numeric;
begin
  if not public.eh_admin() then
    raise exception 'Só administradores mudam valores.' using errcode = '42501';
  end if;
  if p_valor is not null and (p_valor < 0 or p_valor > 100000) then
    raise exception 'Confira o valor.' using errcode = '22023';
  end if;
  select valor into v_antes from public.certificados where id = p_cert for update;
  if not found then raise exception 'Certificado não encontrado.' using errcode = '22023'; end if;
  update public.certificados set valor = p_valor where id = p_cert;
  perform public.registrar('financeiro.valor', p_cert, jsonb_build_object('valor', v_antes), jsonb_build_object('valor', p_valor));
end $$;
revoke all on function public.definir_valor(text, numeric) from public, anon;
grant execute on function public.definir_valor(text, numeric) to authenticated;

-- Juntar dois cadastros da mesma pessoa (só administrador)
create or replace function public.juntar_clientes(p_de uuid, p_para uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.clientes;
  b public.clientes;
begin
  if not public.eh_admin() then
    raise exception 'Só administradores juntam cadastros.' using errcode = '42501';
  end if;
  select * into a from public.clientes where id = p_de for update;
  select * into b from public.clientes where id = p_para for update;
  if a.id is null or b.id is null or a.id = b.id or a.tipo <> 'cliente' then
    raise exception 'Escolha dois cadastros diferentes; loja parceira não pode ser absorvida.' using errcode = '22023';
  end if;
  update public.certificados set cliente_id = b.id where cliente_id = a.id;
  update public.solicitacoes set cliente_id = b.id where cliente_id = a.id;
  delete from public.clientes where id = a.id;
  update public.clientes set email = coalesce(email, a.email), instagram = coalesce(instagram, a.instagram),
    observacoes = coalesce(observacoes, a.observacoes) where id = b.id;
  perform public.registrar('clientes.juntar', b.nome, to_jsonb(a), to_jsonb(b));
end $$;
revoke all on function public.juntar_clientes(uuid, uuid) from public, anon;
grant execute on function public.juntar_clientes(uuid, uuid) to authenticated;

-- Certificados que já estão no painel: do mais antigo para o mais novo
do $$
declare c record;
begin
  for c in select id, titular, email_cliente from public.certificados
           where cliente_id is null and trim(titular) <> '' order by emissao, criado_em, id loop
    update public.certificados set cliente_id = public.cliente_do_certificado(c.titular, c.email_cliente) where id = c.id;
  end loop;
end $$;
