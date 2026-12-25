-- ============================================================================
-- Certificados: validade sempre permanente, corrigir dados e apagar
-- · só administradores corrigem e apagam, e tudo fica no registro
-- Pode ser aplicada mais de uma vez sem duplicar nada.
-- ============================================================================

-- Nome do arquivo da imagem, quando não é "<número>.jpg" (o número foi corrigido)
alter table public.certificados add column if not exists arquivo text;

-- O número corrigido acompanha quem aponta para ele
alter table public.solicitacoes drop constraint if exists solicitacoes_certificado_id_fkey;
alter table public.solicitacoes add constraint solicitacoes_certificado_id_fkey
  foreign key (certificado_id) references public.certificados (id) on update cascade on delete restrict;
alter table public.envios drop constraint if exists envios_certificado_id_fkey;
alter table public.envios add constraint envios_certificado_id_fkey
  foreign key (certificado_id) references public.certificados (id) on update cascade on delete cascade;
alter table public.emissoes drop constraint if exists emissoes_certificado_id_fkey;
alter table public.emissoes add constraint emissoes_certificado_id_fkey
  foreign key (certificado_id) references public.certificados (id) on update cascade on delete cascade;
alter table public.consultas drop constraint if exists consultas_certificado_id_fkey;
alter table public.consultas add constraint consultas_certificado_id_fkey
  foreign key (certificado_id) references public.certificados (id) on update cascade on delete set null;

-- Continua sem poder mudar por fora: só as funções abaixo abrem a exceção
create or replace function public.certificado_imutavel() returns trigger
language plpgsql set search_path = '' as $$
declare
  livres text[] := array['enviado_em', 'enviado_para', 'drive_url', 'email_cliente', 'cliente_id', 'valor'];
begin
  if coalesce(current_setting('legitt.corrigir', true), '') = 'sim' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Certificado emitido não pode ser apagado.';
  end if;
  if (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
    raise exception 'Certificado emitido não pode ser alterado.';
  end if;
  return new;
end $$;

-- Validade permanente também para os trazidos (a data impressa fica anotada)
create or replace function public.certificado_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.validade is not null then
    new.dados := new.dados || jsonb_build_object('validade_impressa', new.validade);
  end if;
  new.validade := null;
  new.dados := new.dados || jsonb_build_object('validade', '');
  if new.origem = 'portal' then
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
  -- "<número>.jpg" já é a imagem de outro certificado: esta ganha outro nome
  if exists (select 1 from public.certificados x where x.arquivo = new.id || '.jpg')
     or exists (select 1 from storage.objects o where o.bucket_id = 'certificados' and o.name = new.id || '.jpg') then
    new.arquivo := new.id || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8) || '.jpg';
  end if;
  return new;
end $$;
revoke all on function public.certificado_preparar() from public, anon, authenticated;

do $$
begin
  perform set_config('legitt.corrigir', 'sim', true);
  update public.certificados set dados = dados || jsonb_build_object('validade', '', 'validade_impressa', validade), validade = null
  where validade is not null;
  perform set_config('legitt.corrigir', '', true);
end $$;

-- Corrigir os dados. A imagem guardada não muda.
create or replace function public.corrigir_certificado(p_id text, p jsonb) returns public.certificados
language plpgsql security definer set search_path = '' as $$
declare
  a public.certificados;
  c public.certificados;
  k text;
  v_outros boolean;
  v_id uuid;
begin
  if not public.eh_admin() then
    raise exception 'Só administradores corrigem certificados.' using errcode = '42501';
  end if;
  select * into a from public.certificados where id = p_id for update;
  if a.id is null then raise exception 'Certificado não encontrado.' using errcode = '22023'; end if;
  c := a;
  foreach k in array array['marca', 'modelo', 'categoria', 'titular', 'autenticador', 'materiais', 'condicao', 'metodo', 'observacoes', 'colaborador'] loop
    if p ? k then c.dados := c.dados || jsonb_build_object(k, left(trim(coalesce(p ->> k, '')), 2000)); end if;
  end loop;
  if jsonb_typeof(p -> 'pontos') = 'array' then c.dados := c.dados || jsonb_build_object('pontos', p -> 'pontos'); end if;
  if p ? 'marca' then c.marca := c.dados ->> 'marca'; end if;
  if p ? 'modelo' then c.modelo := c.dados ->> 'modelo'; end if;
  if p ? 'categoria' then c.categoria := c.dados ->> 'categoria'; end if;
  if p ? 'titular' then c.titular := c.dados ->> 'titular'; end if;
  if p ? 'autenticador' then c.autenticador := c.dados ->> 'autenticador'; end if;
  if c.marca = '' then raise exception 'Informe a marca.' using errcode = '22023'; end if;
  if p ? 'emissao' then
    begin c.emissao := (p ->> 'emissao')::date; exception when others then c.emissao := null; end;
    if c.emissao is null then raise exception 'Informe a data de emissão.' using errcode = '22023'; end if;
    c.dados := c.dados || jsonb_build_object('emissao', c.emissao);
  end if;
  if p ? 'email_cliente' then
    c.email_cliente := nullif(lower(trim(coalesce(p ->> 'email_cliente', ''))), '');
    if c.email_cliente !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Confira o e-mail do cliente.' using errcode = '22023'; end if;
  end if;

  -- número, parecer e código: só dos lidos de uma imagem. Nos outros eles vêm da assinatura.
  if p ? 'id' then c.id := upper(trim(p ->> 'id')); if c.id = upper(a.id) then c.id := a.id; end if; end if;
  if p ? 'veredito' then c.veredito := p ->> 'veredito'; end if;
  if p ? 'codigo' then c.codigo := nullif(upper(trim(p ->> 'codigo')), ''); end if;
  if c.veredito is null or c.veredito not in ('autentico', 'inautentico') then raise exception 'Escolha o parecer.' using errcode = '22023'; end if;
  if c.veredito = 'inautentico' then c.codigo := null; end if;
  if (c.id, c.veredito, c.codigo) is distinct from (a.id, a.veredito, a.codigo) then
    if a.origem <> 'importado' or a.sig is not null then
      raise exception 'Número, parecer e código deste certificado vêm da assinatura e não mudam. Se estiverem errados, apague e emita outro.' using errcode = '22023';
    end if;
    if c.id is null or c.id !~ '^[A-Z0-9._-]{3,40}$' and c.id <> a.id then raise exception 'Número inválido.' using errcode = '22023'; end if;
    if c.codigo is distinct from a.codigo and c.codigo is not null and c.codigo !~ '^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$' then
      raise exception 'O código tem 3 grupos de 4 (XXXX-XXXX-XXXX).' using errcode = '22023';
    end if;
    if c.id <> a.id and exists (select 1 from public.certificados x where upper(x.id) = c.id) then
      raise exception 'Já existe um certificado com o número %.', c.id using errcode = '22023';
    end if;
    c.dados := c.dados || jsonb_build_object('id', c.id, 'veredito', c.veredito, 'codigo', coalesce(c.codigo, ''));
    if c.id <> a.id then c.arquivo := coalesce(a.arquivo, a.id || '.jpg'); end if;
  end if;

  -- o cadastro do cliente acompanha a correção
  if public.nome_norm(c.titular) <> public.nome_norm(a.titular) or c.email_cliente is distinct from a.email_cliente or c.cliente_id is null then
    select exists (select 1 from public.certificados x where x.cliente_id = a.cliente_id and x.id <> a.id)
        or exists (select 1 from public.solicitacoes s where s.cliente_id = a.cliente_id) into v_outros;
    if a.cliente_id is not null and c.titular <> '' and not v_outros
       and exists (select 1 from public.clientes l where l.id = a.cliente_id and l.tipo = 'cliente' and public.nome_norm(l.nome) = public.nome_norm(a.titular)) then
      -- cadastro que só existe por causa deste certificado: vai para a pessoa certa, ou é corrigido
      select l.id into v_id from public.clientes l
      where l.id <> a.cliente_id and l.tipo = 'cliente' and public.nome_norm(l.nome) = public.nome_norm(c.titular)
        and (l.email is null or c.email_cliente is null or lower(l.email) = c.email_cliente)
      order by l.criado_em limit 1;
      if v_id is not null then c.cliente_id := v_id;
      else update public.clientes set nome = left(c.titular, 120), email = coalesce(c.email_cliente, email) where id = a.cliente_id; end if;
    else
      c.cliente_id := public.cliente_do_pedido(c.titular, c.email_cliente, c.loja_id);
    end if;
  end if;

  perform set_config('legitt.corrigir', 'sim', true);
  update public.certificados set id = c.id, veredito = c.veredito, codigo = c.codigo, marca = c.marca, modelo = c.modelo, categoria = c.categoria,
    titular = c.titular, autenticador = c.autenticador, emissao = c.emissao, email_cliente = c.email_cliente, cliente_id = c.cliente_id,
    dados = c.dados, arquivo = c.arquivo
  where id = a.id returning * into c;
  if v_id is not null then -- o cadastro com o nome lido errado ficou vazio
    delete from public.clientes l where l.id = a.cliente_id and l.instagram is null and coalesce(l.observacoes, '') = '';
  end if;
  if c.id <> a.id then
    update public.certificados set dados = dados || jsonb_build_object('anterior', c.id) where dados ->> 'anterior' = a.id;
  end if;
  perform set_config('legitt.corrigir', '', true);
  perform public.registrar('certificado.corrigir', c.id, to_jsonb(a), to_jsonb(c));
  return c;
end $$;
revoke all on function public.corrigir_certificado(text, jsonb) from public, anon;
grant execute on function public.corrigir_certificado(text, jsonb) to authenticated;

-- Apagar: some do aplicativo e do site. Os dados ficam só no registro.
create or replace function public.apagar_certificado(p_id text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c public.certificados;
  s public.solicitacoes;
begin
  if not public.eh_admin() then
    raise exception 'Só administradores apagam certificados.' using errcode = '42501';
  end if;
  select * into c from public.certificados where id = p_id for update;
  if c.id is null then raise exception 'Certificado não encontrado.' using errcode = '22023'; end if;
  -- o pedido que gerou o certificado volta para a fila
  update public.solicitacoes set certificado_id = null, estado = 'na_fila', emitida_em = null, entregue_em = null,
    autenticador_id = null, assumida_em = null, avisou_perto = false, avisou_atraso = false, atualizado_em = now(),
    vence_em = now() + make_interval(mins => (select prazo_minutos from public.regras where id = 1))
  where certificado_id = c.id returning * into s;
  if s.id is not null then perform public.evento(s.id, 'reaberta', 'O certificado ' || c.id || ' foi apagado.'); end if;
  perform set_config('legitt.corrigir', 'sim', true);
  delete from public.certificados where id = c.id;
  perform set_config('legitt.corrigir', '', true);
  perform public.registrar('certificado.apagar', c.id, to_jsonb(c), null);
  return coalesce(c.arquivo, c.id || '.jpg');
end $$;
revoke all on function public.apagar_certificado(text) from public, anon;
grant execute on function public.apagar_certificado(text) to authenticated;

-- Imagens: o nome do arquivo pode ser diferente do número
drop policy if exists certificados_imagem_ver on storage.objects;
create policy certificados_imagem_ver on storage.objects for select to authenticated
  using (bucket_id = 'certificados' and (public.eh_admin() or exists (
    select 1 from public.certificados c
    where coalesce(c.arquivo, c.id || '.jpg') = name
      and (public.eh_equipe() or (c.loja_id is not null and c.loja_id = public.minha_loja())))));
drop policy if exists certificados_imagem_enviar on storage.objects;
create policy certificados_imagem_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'certificados' and exists (
    select 1 from public.certificados c
    where coalesce(c.arquivo, c.id || '.jpg') = name
      and ((c.emitido_por = auth.uid() and public.papel_efetivo() in ('admin', 'autenticador'))
           or (c.origem = 'importado' and public.eh_admin()))));
-- só dá para apagar a imagem que já não é de nenhum certificado
drop policy if exists certificados_imagem_apagar on storage.objects;
create policy certificados_imagem_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'certificados' and public.eh_admin()
    and not exists (select 1 from public.certificados c where coalesce(c.arquivo, c.id || '.jpg') = name));
