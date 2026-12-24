-- Permissões explícitas em cada tabela.
-- Projetos novos do Supabase não liberam tabelas sozinhos; a cópia local liberava.
-- Aqui tudo é zerado e liberado de novo, igual nos dois. As regras de linha (RLS)
-- continuam decidindo o que cada pessoa vê; isto só abre a porta da tabela.
revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all sequences in schema public from anon, authenticated, service_role;

-- Funções de servidor (equipe) usam service_role
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Pessoas que entraram no portal
grant select, insert, update, delete on public.clientes to authenticated;
grant select on public.perfis to authenticated;
grant select, insert, update on public.solicitacoes to authenticated;
grant select on public.avisos to authenticated;
grant update (lido_em) on public.avisos to authenticated;
grant select on public.registro to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Tabelas futuras não nascem abertas: cada migração libera o que precisa
alter default privileges in schema public revoke all on tables from anon, authenticated;
