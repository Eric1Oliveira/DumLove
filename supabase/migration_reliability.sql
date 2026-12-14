-- DumLove — correção de confiabilidade dos convites.
-- Execute uma vez no SQL Editor do Supabase em projetos já existentes.
-- Serializa resgates no nível do casal e revalida o convite após adquirir o lock.

create or replace function public.redeem_invitation(invite_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.invitations; u uuid := auth.uid(); target_couple uuid;
begin
  if u is null then raise exception 'not authenticated'; end if;

  select couple_id into target_couple
    from public.invitations
    where code = invite_code and status = 'pending'
    limit 1;
  if not found then raise exception 'convite invalido ou ja utilizado'; end if;

  perform 1 from public.couples where id = target_couple for update;

  select * into inv
    from public.invitations
    where code = invite_code and couple_id = target_couple and status = 'pending'
    limit 1
    for update;
  if not found then raise exception 'convite invalido ou ja utilizado'; end if;

  if inv.created_by = u then raise exception 'voce nao pode aceitar o proprio convite'; end if;
  if exists(select 1 from public.couple_members where user_id = u) then raise exception 'voce ja faz parte de um casal'; end if;
  if (select count(*) from public.couple_members where couple_id = inv.couple_id) >= 2 then raise exception 'este casal ja esta completo'; end if;

  insert into public.couple_members(couple_id, user_id, role) values (inv.couple_id, u, 'member');
  update public.invitations set status = 'accepted', accepted_by = u, accepted_at = now() where id = inv.id;
  return inv.couple_id;
end;
$$;
