-- ============================================================================
-- Site público: conferir se um certificado é da Legitt, sem conta.
-- O visitante não lê nenhuma tabela: só chama verificar_certificado, que devolve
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

-- O site só confere certificados: sai o pedido de autenticação da primeira versão
-- (não faz nada se ela nunca foi aplicada; pedidos já recebidos continuam na fila)
drop policy if exists fotos_arquivo_site on storage.objects;
drop function if exists public.fotos_enviadas(uuid);
drop function if exists public.foto_do_pedido(uuid, text, text, int, int, real, boolean);
drop function if exists public.pedido_aceita_foto(text);
drop function if exists public.pedir_autenticacao(jsonb);
drop function if exists public.pedido_publico(uuid);
drop function if exists public.regras_do_site();
