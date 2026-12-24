-- Entrada só com e-mail e senha (decisão da Legitt em 24/12/2026):
-- o administrador deixa de precisar do código do celular para valer como administrador.
create or replace function public.papel_efetivo() returns public.papel
language sql stable security definer set search_path = '' as $$
  select p.papel
  from public.perfis p
  where p.id = auth.uid() and p.ativo
$$;

drop function if exists public.sessao_aal();
