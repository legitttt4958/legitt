-- ============================================================================
-- Portal Legitt · Fase 2 · Certificados
--
-- A chave de assinatura fica no cofre do Supabase (Vault) e nunca sai do banco:
-- o código e a Cifra são calculados aqui dentro, com a mesma conta do
-- aplicativo atual (HMAC-SHA256 da chave sobre "LEGITT-COD|<número>" e
-- "LEGITT-CIFRA|<número>"). Por isso saem idênticos.
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Cofre: só funções do próprio banco leem os segredos
-- ---------------------------------------------------------------------------
create or replace function public.segredo_gravar(p_nome text, p_valor text, p_descricao text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = p_nome;
  if v_id is null then
    perform vault.create_secret(p_valor, p_nome, p_descricao);
  else
    perform vault.update_secret(v_id, p_valor, p_nome, p_descricao);
  end if;
end $$;

create or replace function public.segredo_ler(p_nome text) returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_nome
$$;

revoke all on function public.segredo_gravar(text, text, text) from public, anon, authenticated;
revoke all on function public.segredo_ler(text) from public, anon, authenticated;
-- A função de servidor (Gmail) lê o endereço e o segredo do Apps Script
grant execute on function public.segredo_ler(text) to service_role;

-- ---------------------------------------------------------------------------
-- As contas do aplicativo atual, sem mudança
-- ---------------------------------------------------------------------------
-- Alfabeto sem letra ambígua (o mesmo B32 do aplicativo)
create or replace function public.b32() returns text
language sql immutable set search_path = '' as $$ select 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' $$;

-- HMAC-SHA256 com a chave (64 caracteres hexadecimais) sobre a mensagem
create or replace function public.hmac_legitt(p_chave_hex text, p_mensagem text) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.hmac(convert_to(p_mensagem, 'UTF8'), decode(p_chave_hex, 'hex'), 'sha256')
$$;

-- Código de validação: 12 caracteres em três blocos (codigoDaAssinatura do app)
create or replace function public.codigo_da_assinatura(p_sig bytea) returns text
language plpgsql immutable set search_path = '' as $$
declare
  s text := '';
begin
  if p_sig is null or length(p_sig) < 12 then return null; end if;
  for i in 0..11 loop
    s := s || substr(public.b32(), (get_byte(p_sig, i) % 32) + 1, 1);
  end loop;
  return substr(s, 1, 4) || '-' || substr(s, 5, 4) || '-' || substr(s, 9, 4);
end $$;

-- Número novo: LGT-ANO-XXXXXX (novoId do app), ano no horário de Brasília
create or replace function public.novo_numero() returns text
language plpgsql volatile set search_path = '' as $$
declare
  b bytea := extensions.gen_random_bytes(6);
  s text := '';
begin
  for i in 0..5 loop
    s := s || substr(public.b32(), (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return 'LGT-' || extract(year from now() at time zone 'America/Sao_Paulo')::int || '-' || s;
end $$;

revoke all on function public.hmac_legitt(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Certificados
-- ---------------------------------------------------------------------------
create table public.certificados (
  id              text primary key check (id ~ '^[A-Za-z0-9._-]{3,40}$'),
  versao          int not null default 2,
  veredito        text not null check (veredito in ('autentico', 'inautentico')),
  marca           text not null default '',
  modelo          text not null default '',
  categoria       text not null default '',
  titular         text not null default '',
  autenticador    text not null default '',
  emissao         date not null,
  validade        date,
  -- código de validação impresso (o "não autêntico" não leva código)
  codigo          text,
  sig             text,          -- assinatura do número, em hexadecimal
  cifra           text,          -- assinatura que desenha a Cifra, em hexadecimal
  dados           jsonb not null default '{}'::jsonb,   -- todos os campos do desenho, sem as fotos
  origem          text not null default 'portal' check (origem in ('portal', 'importado')),
  loja_id         uuid references public.clientes (id) on delete restrict,
  email_cliente   text check (email_cliente is null or email_cliente ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  enviado_em      timestamptz,
  enviado_para    text,
  drive_url       text,
  emitido_por     uuid references auth.users (id) on delete set null,
  criado_em       timestamptz not null default now()
);
create index certificados_emissao on public.certificados (emissao desc, criado_em desc);
create index certificados_loja on public.certificados (loja_id);
create index certificados_codigo on public.certificados (codigo);
create index certificados_busca on public.certificados
  (lower(id || ' ' || marca || ' ' || modelo || ' ' || titular || ' ' || coalesce(codigo, '')));

alter table public.certificados enable row level security;

-- Equipe vê todos; loja parceira vê só os da própria loja. Ninguém grava direto:
-- emitir e importar passam pelas funções abaixo, que conferem a função da pessoa.
create policy certificados_ver on public.certificados for select to authenticated
  using (public.eh_equipe() or (loja_id is not null and loja_id = public.minha_loja()));

grant select on public.certificados to authenticated;
grant select, insert, update, delete on public.certificados to service_role;

-- Certificado emitido não muda (só os campos de entrega e arquivo)
create or replace function public.certificado_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Certificado emitido não pode ser apagado.';
  end if;
  if (to_jsonb(new) - array['enviado_em', 'enviado_para', 'drive_url', 'email_cliente'])
     is distinct from (to_jsonb(old) - array['enviado_em', 'enviado_para', 'drive_url', 'email_cliente']) then
    raise exception 'Certificado emitido não pode ser alterado.';
  end if;
  return new;
end $$;
create trigger certificado_sem_mudanca before update or delete on public.certificados
  for each row execute function public.certificado_imutavel();

-- ---------------------------------------------------------------------------
-- Chave de assinatura
-- ---------------------------------------------------------------------------
create or replace function public.chave_guardada() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.eh_admin() and exists (select 1 from vault.secrets where name = 'legitt_chave_assinatura')
$$;

-- Guarda a chave. Para conferir que é a chave certa, informe um certificado já
-- emitido com ela (número e código). Trocar uma chave já guardada exige a prova.
create or replace function public.guardar_chave(p_chave text, p_numero text default null, p_codigo text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_chave text := lower(regexp_replace(coalesce(p_chave, ''), '[^0-9a-fA-F]', '', 'g'));
  v_existia boolean := exists (select 1 from vault.secrets where name = 'legitt_chave_assinatura');
  v_codigo text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  v_calc text;
begin
  if not public.eh_admin() then
    raise exception 'Só administradores guardam a chave de assinatura.' using errcode = '42501';
  end if;
  if v_chave !~ '^[0-9a-f]{64}$' then
    raise exception 'A chave tem 64 caracteres (números de 0 a 9 e letras de a até f).' using errcode = '22023';
  end if;
  if coalesce(p_numero, '') <> '' then
    v_calc := replace(public.codigo_da_assinatura(public.hmac_legitt(v_chave, 'LEGITT-COD|' || trim(p_numero))), '-', '');
    if v_calc is distinct from v_codigo then
      raise exception 'Essa chave não gera o código desse certificado. Confira a chave, o número e o código.' using errcode = '22023';
    end if;
  elsif v_existia then
    raise exception 'Para trocar a chave, informe um certificado já emitido com ela.' using errcode = '22023';
  end if;
  perform public.segredo_gravar('legitt_chave_assinatura', v_chave, 'Chave de assinatura dos certificados');
  perform public.registrar(case when v_existia then 'chave.trocar' else 'chave.guardar' end,
                           'chave de assinatura', null,
                           case when coalesce(p_numero, '') <> '' then jsonb_build_object('conferida_com', trim(p_numero)) else null end);
end $$;

revoke all on function public.guardar_chave(text, text, text) from public, anon;
grant execute on function public.guardar_chave(text, text, text) to authenticated;
revoke all on function public.chave_guardada() from public, anon;
grant execute on function public.chave_guardada() to authenticated;

-- ---------------------------------------------------------------------------
-- Emitir: gera número, código e Cifra com a chave do cofre e grava o certificado
-- ---------------------------------------------------------------------------
create or replace function public.emitir_certificado(p jsonb) returns public.certificados
language plpgsql security definer set search_path = '' as $$
declare
  v_chave text := public.segredo_ler('legitt_chave_assinatura');
  v_papel public.papel := public.papel_efetivo();
  v_id text;
  v_sig bytea;
  v_cifra bytea;
  v_veredito text := coalesce(p ->> 'veredito', '');
  v_loja uuid := nullif(p ->> 'loja_id', '')::uuid;
  v_email text := nullif(trim(coalesce(p ->> 'email_cliente', '')), '');
  v_dados jsonb;
  v_cert public.certificados;
begin
  if v_papel is null or v_papel not in ('admin', 'autenticador') then
    raise exception 'Só autenticadores e administradores emitem certificados.' using errcode = '42501';
  end if;
  if v_chave is null then
    raise exception 'A chave de assinatura ainda não foi guardada no portal. Peça a um administrador.' using errcode = '55000';
  end if;
  if v_veredito not in ('autentico', 'inautentico') then
    raise exception 'Escolha o parecer: autêntico ou não autêntico.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p ->> 'marca', ''))) = 0 then
    raise exception 'Informe a marca.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p ->> 'autenticador', ''))) = 0 then
    raise exception 'Informe o autenticador.' using errcode = '22023';
  end if;
  if v_loja is not null and not exists (select 1 from public.clientes c where c.id = v_loja and c.tipo = 'loja') then
    raise exception 'Loja parceira não encontrada.' using errcode = '22023';
  end if;
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'O e-mail do cliente parece incompleto.' using errcode = '22023';
  end if;

  loop
    v_id := public.novo_numero();
    exit when not exists (select 1 from public.certificados c where c.id = v_id);
  end loop;
  v_sig := public.hmac_legitt(v_chave, 'LEGITT-COD|' || v_id);
  v_cifra := public.hmac_legitt(v_chave, 'LEGITT-CIFRA|' || v_id);

  -- Campos do desenho, os mesmos do aplicativo (sem as fotos, que viram imagem)
  v_dados := jsonb_build_object(
    'marca', trim(coalesce(p ->> 'marca', '')),
    'modelo', trim(coalesce(p ->> 'modelo', '')),
    'categoria', trim(coalesce(p ->> 'categoria', '')),
    'materiais', trim(coalesce(p ->> 'materiais', '')),
    'condicao', trim(coalesce(p ->> 'condicao', '')),
    'titular', trim(coalesce(p ->> 'titular', '')),
    'metodo', trim(coalesce(p ->> 'metodo', '')),
    'pontos', coalesce(p -> 'pontos', '[]'::jsonb),
    'observacoes', trim(coalesce(p ->> 'observacoes', '')),
    'autenticador', trim(coalesce(p ->> 'autenticador', '')),
    'colaborador', trim(coalesce(p ->> 'colaborador', '')),
    'veredito', v_veredito,
    'anterior', trim(coalesce(p ->> 'anterior', '')),
    'emissao', coalesce(nullif(p ->> 'emissao', ''), (now() at time zone 'America/Sao_Paulo')::date::text),
    'validade', coalesce(p ->> 'validade', ''),
    'marcaDagua', coalesce((p ->> 'marcaDagua')::boolean, true),
    'legendas', coalesce(p -> 'legendas', '[]'::jsonb),
    'link', '',
    'versao', 2
  );

  insert into public.certificados (id, versao, veredito, marca, modelo, categoria, titular, autenticador,
    emissao, validade, codigo, sig, cifra, dados, origem, loja_id, email_cliente, emitido_por)
  values (v_id, 2, v_veredito, v_dados ->> 'marca', v_dados ->> 'modelo', v_dados ->> 'categoria',
    v_dados ->> 'titular', v_dados ->> 'autenticador', (v_dados ->> 'emissao')::date,
    nullif(v_dados ->> 'validade', '')::date,
    case when v_veredito = 'autentico' then public.codigo_da_assinatura(v_sig) end,
    encode(v_sig, 'hex'), encode(v_cifra, 'hex'), v_dados, 'portal', v_loja, v_email, auth.uid())
  returning * into v_cert;

  perform public.registrar('certificado.emitir', v_id, null,
    jsonb_build_object('marca', v_cert.marca, 'veredito', v_veredito, 'titular', v_cert.titular));
  return v_cert;
end $$;

revoke all on function public.emitir_certificado(jsonb) from public, anon;
grant execute on function public.emitir_certificado(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Importar do aplicativo atual: nunca sobrescreve, nunca duplica
-- ---------------------------------------------------------------------------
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
    exception when others then
      v_invalidos := v_invalidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm);
      continue;
    end;

    if exists (select 1 from public.certificados x where x.id = v_id) or v_id = any (v_novos) then
      v_existentes := v_existentes || v_id;
      continue;
    end if;

    -- O código é o que já foi impresso: o guardado (certificado antigo) ou o da assinatura
    v_codigo := case
      when v_veredito = 'inautentico' then null
      when nullif(c ->> 'codigo', '') is not null then upper(c ->> 'codigo')
      when nullif(c ->> 'sig', '') is not null then public.codigo_da_assinatura(decode(c ->> 'sig', 'hex'))
    end;
    v_versao := coalesce(nullif(c ->> 'versao', '')::int, 1);

    if not p_simular then
      insert into public.certificados (id, versao, veredito, marca, modelo, categoria, titular, autenticador,
        emissao, validade, codigo, sig, cifra, dados, origem, emitido_por)
      values (v_id, v_versao, v_veredito, coalesce(c ->> 'marca', ''), coalesce(c ->> 'modelo', ''),
        coalesce(c ->> 'categoria', ''), coalesce(c ->> 'titular', ''), coalesce(c ->> 'autenticador', ''),
        v_emissao, nullif(c ->> 'validade', '')::date, v_codigo,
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

revoke all on function public.importar_certificados(jsonb, boolean) from public, anon;
grant execute on function public.importar_certificados(jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Gmail (Google Apps Script): endereço e segredo ficam no cofre
-- ---------------------------------------------------------------------------
create or replace function public.configurar_gmail(p_url text, p_segredo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then
    raise exception 'Só administradores configuram o envio por e-mail.' using errcode = '42501';
  end if;
  if coalesce(p_url, '') !~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$' then
    raise exception 'O endereço do Apps Script começa com https://script.google.com/macros/s/ e termina com /exec.' using errcode = '22023';
  end if;
  if length(coalesce(p_segredo, '')) < 24 then
    raise exception 'Segredo curto demais.' using errcode = '22023';
  end if;
  perform public.segredo_gravar('legitt_gmail_url', p_url, 'Endereço do Apps Script de envio');
  perform public.segredo_gravar('legitt_gmail_segredo', p_segredo, 'Segredo combinado com o Apps Script');
  perform public.registrar('gmail.configurar', 'envio por e-mail', null, null);
end $$;

create or replace function public.gmail_configurado() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.eh_equipe() and exists (select 1 from vault.secrets where name = 'legitt_gmail_url')
$$;

revoke all on function public.configurar_gmail(text, text) from public, anon;
grant execute on function public.configurar_gmail(text, text) to authenticated;
revoke all on function public.gmail_configurado() from public, anon;
grant execute on function public.gmail_configurado() to authenticated;

-- Envios nas últimas 24 horas (o Gmail comum aceita 100 destinatários por dia)
create or replace function public.envios_hoje() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.registro r
  where r.acao in ('certificado.enviar', 'gmail.testar') and r.quando > now() - interval '24 hours'
$$;
revoke all on function public.envios_hoje() from public, anon, authenticated;
grant execute on function public.envios_hoje() to service_role;

-- ---------------------------------------------------------------------------
-- Imagens dos certificados (1080 × 1350) no armazenamento do Supabase.
-- O PDF em alta e as fotos originais vão para o Google Drive.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certificados', 'certificados', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- Ver: quem vê o certificado vê a imagem
create policy certificados_imagem_ver on storage.objects for select to authenticated
  using (bucket_id = 'certificados' and exists (
    select 1 from public.certificados c
    where c.id || '.jpg' = name
      and (public.eh_equipe() or (c.loja_id is not null and c.loja_id = public.minha_loja()))));

-- Enviar: só a imagem do certificado que a própria pessoa emitiu (ou que um
-- administrador importou), uma vez. Sem permissão de trocar nem apagar.
create policy certificados_imagem_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'certificados' and exists (
    select 1 from public.certificados c
    where c.id || '.jpg' = name
      and ((c.emitido_por = auth.uid() and public.papel_efetivo() in ('admin', 'autenticador'))
           or (c.origem = 'importado' and public.eh_admin()))));
