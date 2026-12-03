-- ============================================================================
-- Llave de sucursales por usuario
-- La persona existe en la empresa (usuarios_empresas) con un rol y las sucursales
-- a las que tiene acceso. Dueño y Admin ven todas; el resto, solo las asignadas.
-- Es parte del núcleo (no depende del módulo Personas). La ficha laboral de
-- Personas refleja esta misma llave.
-- ============================================================================

alter table public.usuarios_empresas add column if not exists sucursales uuid[] not null default '{}';
alter table public.invitaciones      add column if not exists sucursales uuid[] not null default '{}';

-- Qué sucursales puede usar el usuario actual en una empresa
create or replace function public.mis_sucursales(p_id_empresa uuid)
returns setof uuid
language sql stable security definer
set search_path to 'public'
as $$
  select s.id
    from public.sucursales s
    join public.usuarios_empresas ue
      on ue.id_empresa = s.id_empresa and ue.id_usuario = auth.uid()
   where s.id_empresa = p_id_empresa
     and (ue.rol in ('Dueño', 'Admin') or s.id = any(ue.sucursales));
$$;

create or replace function public.puede_usar_sucursal(p_id_sucursal uuid)
returns boolean
language sql stable security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.sucursales s
     where s.id = p_id_sucursal
       and s.id in (select public.mis_sucursales(s.id_empresa)));
$$;

revoke all on function public.mis_sucursales(uuid) from public, anon;
revoke all on function public.puede_usar_sucursal(uuid) from public, anon;
grant execute on function public.mis_sucursales(uuid) to authenticated;
grant execute on function public.puede_usar_sucursal(uuid) to authenticated;

-- Limpia una lista de sucursales: solo las de la empresa, sin repetidos
create or replace function public._sucursales_validas(p_id_empresa uuid, p_sucursales uuid[])
returns uuid[]
language sql stable security definer
set search_path to 'public'
as $$
  select coalesce(array_agg(distinct s.id), '{}')
    from public.sucursales s
   where s.id_empresa = p_id_empresa and s.id = any(coalesce(p_sucursales, '{}'));
$$;
revoke all on function public._sucursales_validas(uuid, uuid[]) from public, anon, authenticated;

-- Dueño/Admin entregan la llave a un miembro
create or replace function public.asignar_sucursales_usuario(p_id_empresa uuid, p_id_usuario uuid, p_sucursales uuid[])
returns uuid[]
language plpgsql security definer
set search_path to 'public'
as $$
declare v uuid[];
begin
  if auth.uid() is null or not public.es_admin_de_empresa(p_id_empresa) then
    raise exception 'Solo Dueños y Administradores pueden asignar sucursales' using errcode = '42501';
  end if;
  v := public._sucursales_validas(p_id_empresa, p_sucursales);
  update public.usuarios_empresas set sucursales = v
   where id_empresa = p_id_empresa and id_usuario = p_id_usuario;
  if not found then raise exception 'El usuario no es parte de la empresa' using errcode = 'P0002'; end if;
  return v;
end $$;
revoke all on function public.asignar_sucursales_usuario(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.asignar_sucursales_usuario(uuid, uuid, uuid[]) to authenticated;

-- Personas: la ficha laboral siempre refleja la llave del usuario
create or replace function public._ficha_refleja_llave()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  select nullif(ue.sucursales, '{}') into new.sucursales
    from public.usuarios_empresas ue
   where ue.id_empresa = new.id_empresa and ue.id_usuario = new.id_usuario;
  return new;
end $$;
drop trigger if exists trg_ficha_refleja_llave on public.hr_fichas_laborales;
create trigger trg_ficha_refleja_llave before insert or update on public.hr_fichas_laborales
  for each row execute function public._ficha_refleja_llave();

create or replace function public._llave_a_ficha()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  update public.hr_fichas_laborales set sucursales = nullif(new.sucursales, '{}')
   where id_empresa = new.id_empresa and id_usuario = new.id_usuario;
  return new;
end $$;
drop trigger if exists trg_llave_a_ficha on public.usuarios_empresas;
create trigger trg_llave_a_ficha after update of sucursales on public.usuarios_empresas
  for each row execute function public._llave_a_ficha();

-- Equipo: ahora incluye las sucursales de cada miembro
drop function if exists public.listar_equipo_empresa(uuid);
create function public.listar_equipo_empresa(p_id_empresa uuid)
returns table(id uuid, id_usuario uuid, nombre text, apellido text, email text, rol text, sucursales uuid[])
language plpgsql stable security definer
set search_path to 'public'
as $function$
begin
  if not public.tiene_acceso_a_empresa(p_id_empresa) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
  select ue.id, ue.id_usuario,
         coalesce(p.nombre, split_part(u.email, '@', 1))::text,
         p.apellido::text, u.email::text, ue.rol::text, ue.sucursales
  from public.usuarios_empresas ue
  join auth.users u on u.id = ue.id_usuario
  left join public.perfiles p on p.id_usuario = ue.id_usuario
  where ue.id_empresa = p_id_empresa
  order by case ue.rol when 'Dueño' then 0 when 'Admin' then 1 else 2 end, 3;
end;
$function$;
revoke all on function public.listar_equipo_empresa(uuid) from public, anon;
grant execute on function public.listar_equipo_empresa(uuid) to authenticated;

-- Invitaciones: se elige la llave al invitar y se entrega al aceptar
drop function if exists public.crear_invitacion(uuid, text, text);
create function public.crear_invitacion(p_id_empresa uuid, p_email text, p_rol text, p_sucursales uuid[] default '{}')
returns uuid
language plpgsql security definer
set search_path to 'public'
as $function$
declare
  v_email text := lower(trim(p_email));
  v_nombre text;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión' using errcode = '42501'; end if;
  if not public.es_admin_de_empresa(p_id_empresa) then
    raise exception 'Solo Dueños y Administradores pueden invitar' using errcode = '42501'; end if;
  if p_rol not in ('Operador', 'Admin') then
    raise exception 'Rol no permitido: %', p_rol using errcode = '22023'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Correo inválido' using errcode = '22023'; end if;
  if exists (select 1 from public.usuarios_empresas ue join auth.users u on u.id = ue.id_usuario
             where ue.id_empresa = p_id_empresa and lower(u.email) = v_email) then
    raise exception 'Este usuario ya es parte de la empresa' using errcode = '23505'; end if;
  if exists (select 1 from public.invitaciones where id_empresa = p_id_empresa
             and lower(email_invitado) = v_email and estado = 'Pendiente') then
    raise exception 'Ya existe una invitación pendiente para este correo' using errcode = '23505'; end if;
  select nombre into v_nombre from public.empresas where id = p_id_empresa;
  insert into public.invitaciones (id_empresa, nombre_empresa, email_invitado, rol, estado, invitado_por, sucursales)
  values (p_id_empresa, v_nombre, v_email, p_rol, 'Pendiente', auth.uid(),
          public._sucursales_validas(p_id_empresa, p_sucursales))
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.crear_invitacion(uuid, text, text, uuid[]) from public, anon;
grant execute on function public.crear_invitacion(uuid, text, text, uuid[]) to authenticated;

-- aceptar_invitacion: entrega también la llave de sucursales
do $$
declare d text;
begin
  select pg_get_functiondef('public.aceptar_invitacion(uuid, jsonb)'::regprocedure) into d;
  if position('v_inv.sucursales' in d) = 0 then
    d := replace(d,
      'insert into public.usuarios_empresas (id_usuario, id_empresa, nombre_empresa, rol)
    values (v_uid, v_inv.id_empresa, v_inv.nombre_empresa, v_inv.rol);',
      'insert into public.usuarios_empresas (id_usuario, id_empresa, nombre_empresa, rol, sucursales)
    values (v_uid, v_inv.id_empresa, v_inv.nombre_empresa, v_inv.rol, coalesce(v_inv.sucursales, ''{}''));');
    if position('v_inv.sucursales' in d) = 0 then raise exception 'aceptar_invitacion: no se encontró el insert esperado'; end if;
    execute d;
  end if;
end $$;

-- Cierre del día: se valida la llave de la sucursal, no solo la empresa
do $$
declare f text; d text;
begin
  foreach f in array array['public.resumen_dia_pos(uuid, date)', 'public.cerrar_dia(uuid, date, text, text, text, jsonb, numeric, jsonb)'] loop
    select pg_get_functiondef(f::regprocedure) into d;
    if position('puede_usar_sucursal' in d) = 0 then
      d := replace(d, 'not public.tiene_acceso_a_empresa(e)', 'not public.puede_usar_sucursal(p_id_sucursal)');
      if position('puede_usar_sucursal' in d) = 0 then raise exception '%: no se encontró la validación esperada', f; end if;
      execute d;
    end if;
  end loop;
end $$;

drop policy if exists acceso_lectura on public.cierres_dia;
create policy acceso_lectura on public.cierres_dia for select
  using (public.tiene_acceso_a_empresa(id_empresa) and public.puede_usar_sucursal(id_sucursal));

-- Miembros que ya existían (no Dueño/Admin): conservan acceso a lo que veían.
-- Si tienen ficha con sucursales, se usa esa; si no, todas las de su empresa.
update public.usuarios_empresas ue
   set sucursales = coalesce(
         (select public._sucursales_validas(ue.id_empresa, f.sucursales)
            from public.hr_fichas_laborales f
           where f.id_empresa = ue.id_empresa and f.id_usuario = ue.id_usuario
             and coalesce(array_length(f.sucursales, 1), 0) > 0
           limit 1),
         (select coalesce(array_agg(s.id), '{}') from public.sucursales s where s.id_empresa = ue.id_empresa))
 where ue.rol not in ('Dueño', 'Admin') and ue.sucursales = '{}';
