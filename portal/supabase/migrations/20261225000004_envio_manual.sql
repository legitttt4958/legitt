-- Envio manual: a equipe manda pelo próprio e-mail e marca aqui como enviado.
create or replace function public.marcar_enviado(p_cert text, p_para text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_para text := lower(trim(coalesce(p_para, '')));
  v_sol uuid;
begin
  if not public.eh_equipe() then
    raise exception 'Só a equipe marca o envio.' using errcode = '42501';
  end if;
  if v_para !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Confira o e-mail do cliente.' using errcode = '22023';
  end if;
  update public.certificados set enviado_em = now(), enviado_para = v_para, email_cliente = coalesce(email_cliente, v_para)
  where id = p_cert;
  if not found then raise exception 'Certificado não encontrado.' using errcode = '22023'; end if;
  update public.solicitacoes set estado = 'entregue', entregue_em = now(), envio_erro = null, envio_erro_em = null, atualizado_em = now()
  where certificado_id = p_cert and estado = 'emitida' returning id into v_sol;
  if v_sol is not null then
    perform public.evento(v_sol, 'entregue', 'Enviado à mão para ' || v_para);
  end if;
  perform public.registrar('certificado.enviar', p_cert, null, jsonb_build_object('para', v_para, 'manual', true));
end $$;
revoke all on function public.marcar_enviado(text, text) from public, anon;
grant execute on function public.marcar_enviado(text, text) to authenticated;
