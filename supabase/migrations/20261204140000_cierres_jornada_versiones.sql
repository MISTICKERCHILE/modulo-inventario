-- ============================================================================
-- Cierre del día: jornada operacional, plazo por rol, versiones y habilitaciones
-- * Cada empresa tiene una hora de corte: lo vendido antes de esa hora pertenece
--   a la jornada anterior (ej. corte 05:00: una venta a la 1:30 es de "ayer").
-- * Cada rol tiene un plazo para cerrar, contado desde el fin de la jornada.
-- * Un cierre guardado no se sobrescribe: se corrige con una nueva versión y la
--   anterior queda en el historial. Corrige quien tiene "Corregir cierres", o
--   alguien a quien esa persona habilitó (con motivo y vencimiento).
-- * Cada rol ve su historial según su alcance (todo, últimos N días o N cierres).
-- ============================================================================

alter table public.empresas add column if not exists hora_corte time not null default '05:00';

alter table public.cierres_dia add column if not exists version int not null default 1;
alter table public.cierres_dia add column if not exists vigente boolean not null default true;
alter table public.cierres_dia add column if not exists reemplazado_por uuid references public.cierres_dia(id) on delete set null;
alter table public.cierres_dia add column if not exists motivo_correccion text;
alter table public.cierres_dia add column if not exists id_habilitacion uuid;

alter table public.cierres_dia drop constraint if exists cierres_dia_id_sucursal_fecha_key;
drop index if exists public.cierres_dia_id_sucursal_fecha_key;
create unique index if not exists cierres_dia_vigente_unico on public.cierres_dia (id_sucursal, fecha) where vigente;

create table if not exists public.cierres_habilitaciones (
  id          uuid primary key default gen_random_uuid(),
  id_empresa  uuid not null references public.empresas(id) on delete cascade,
  id_sucursal uuid not null references public.sucursales(id) on delete cascade,
  fecha       date not null,
  id_usuario  uuid not null references auth.users(id) on delete cascade,  -- a quién se habilita
  motivo      text not null,
  creado_por  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  vence_en    timestamptz not null,
  usado_en    timestamptz
);
create index if not exists cierres_habilitaciones_idx on public.cierres_habilitaciones (id_sucursal, fecha);
alter table public.cierres_habilitaciones enable row level security;
drop policy if exists lectura on public.cierres_habilitaciones;
create policy lectura on public.cierres_habilitaciones for select
  using (id_usuario = auth.uid() or (public.tengo_permiso(id_empresa, 'ventas_corregir_cierre') and public.puede_usar_sucursal(id_sucursal)));

-- Jornada operacional actual de una empresa
create or replace function public.jornada_actual(p_id_empresa uuid)
returns date
language sql stable security definer
set search_path to 'public'
as $$
  select ((now() at time zone e.zona_horaria) - e.hora_corte)::date from public.empresas e where e.id = p_id_empresa;
$$;
revoke all on function public.jornada_actual(uuid) from public, anon;
grant execute on function public.jornada_actual(uuid) to authenticated;

-- Hasta cuándo el usuario actual puede cerrar la jornada p_fecha (null = sin límite)
create or replace function public.limite_cierre(p_id_empresa uuid, p_fecha date)
returns timestamptz
language sql stable security definer
set search_path to 'public'
as $$
  select case when (public.mi_alcance(p_id_empresa)->>'plazo_cierre_horas') is null then null
              else (((p_fecha + 1) + e.hora_corte) at time zone e.zona_horaria)
                   + make_interval(hours => (public.mi_alcance(p_id_empresa)->>'plazo_cierre_horas')::int) end
    from public.empresas e where e.id = p_id_empresa;
$$;
revoke all on function public.limite_cierre(uuid, date) from public, anon;
grant execute on function public.limite_cierre(uuid, date) to authenticated;

-- ¿El cierre de esa fecha está dentro del historial que el usuario puede ver?
create or replace function public.cierre_en_alcance(p_id_empresa uuid, p_id_sucursal uuid, p_fecha date)
returns boolean
language plpgsql stable security definer
set search_path to 'public'
as $$
declare a jsonb := public.mi_alcance(p_id_empresa); v_modo text; v_n int;
begin
  if a is null then return false; end if;
  v_modo := a->>'historial_modo'; v_n := coalesce((a->>'historial_valor')::int, 0);
  if v_modo = 'todo' then return true; end if;
  if v_modo = 'dias' then return p_fecha >= public.jornada_actual(p_id_empresa) - v_n; end if;
  -- últimos N cierres de esa sucursal
  return p_fecha >= coalesce((select min(fecha) from (
            select fecha from public.cierres_dia
             where id_sucursal = p_id_sucursal and vigente
             order by fecha desc limit greatest(v_n, 1)) t), p_fecha);
end $$;
revoke all on function public.cierre_en_alcance(uuid, uuid, date) from public, anon;
grant execute on function public.cierre_en_alcance(uuid, uuid, date) to authenticated;

drop policy if exists acceso_lectura on public.cierres_dia;
create policy acceso_lectura on public.cierres_dia for select
  using (public.tiene_acceso_a_empresa(id_empresa) and public.puede_usar_sucursal(id_sucursal)
         and public.tengo_permiso(id_empresa, 'ventas_cierre')
         and public.cierre_en_alcance(id_empresa, id_sucursal, fecha));

-- Ventas del POS por jornada (respeta la hora de corte)
create or replace function public._ventas_dia_por_metodo(p_id_sucursal uuid, p_fecha date)
returns table(id_metodo_pago uuid, nombre text, tipo text, moneda text, sistema numeric, n bigint)
language sql stable security definer
set search_path to 'public'
as $function$
  select m.id, m.nombre, m.tipo, m.moneda, sum(v.total), count(*)
    from public.ventas v
    join public.sucursales s on s.id = v.id_sucursal
    join public.empresas e on e.id = s.id_empresa
    join public.metodos_pago m on m.id = v.id_metodo_pago
   where v.id_sucursal = p_id_sucursal and v.origen = 'POS' and v.estado = 'COMPLETADA'
     and ((v.created_at at time zone e.zona_horaria) - e.hora_corte)::date = p_fecha
   group by m.id, m.nombre, m.tipo, m.moneda
$function$;

-- Estado de una jornada para la pantalla de cierre
create or replace function public.estado_cierre_dia(p_id_sucursal uuid, p_fecha date)
returns jsonb
language plpgsql stable security definer
set search_path to 'public'
as $$
declare e uuid; c public.cierres_dia%rowtype; h public.cierres_habilitaciones%rowtype; v_lim timestamptz; v_corr boolean;
begin
  select id_empresa into e from public.sucursales where id = p_id_sucursal;
  if e is null or not public.puede_usar_sucursal(p_id_sucursal) or not public.tengo_permiso(e, 'ventas_cierre') then
    raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into c from public.cierres_dia where id_sucursal = p_id_sucursal and fecha = p_fecha and vigente;
  select * into h from public.cierres_habilitaciones
   where id_sucursal = p_id_sucursal and fecha = p_fecha and id_usuario = auth.uid() and usado_en is null and vence_en > now()
   order by created_at desc limit 1;
  v_lim := public.limite_cierre(e, p_fecha);
  v_corr := public.tengo_permiso(e, 'ventas_corregir_cierre');
  return jsonb_build_object(
    'jornada_actual', public.jornada_actual(e),
    'cerrado', c.id is not null,
    'cierre', case when c.id is null then null else to_jsonb(c) end,
    'puede_corregir', v_corr,
    'habilitacion', case when h.id is null then null else jsonb_build_object('motivo', h.motivo, 'vence_en', h.vence_en) end,
    'limite', v_lim,
    'vencido', c.id is null and v_lim is not null and now() > v_lim and not v_corr and h.id is null,
    'futuro', p_fecha > public.jornada_actual(e));
end $$;
revoke all on function public.estado_cierre_dia(uuid, date) from public, anon;
grant execute on function public.estado_cierre_dia(uuid, date) to authenticated;

-- Habilitar a una persona para cerrar o corregir una jornada
create or replace function public.habilitar_cierre(p_id_sucursal uuid, p_fecha date, p_id_usuario uuid, p_motivo text, p_horas int default 24)
returns uuid
language plpgsql security definer
set search_path to 'public'
as $$
declare e uuid; v_id uuid; v_ue public.usuarios_empresas%rowtype;
begin
  select id_empresa into e from public.sucursales where id = p_id_sucursal;
  if e is null or auth.uid() is null or not public.puede_usar_sucursal(p_id_sucursal)
     or not public.tengo_permiso(e, 'ventas_corregir_cierre') then
    raise exception 'No tienes permiso para habilitar correcciones' using errcode = '42501'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo' using errcode = '22023'; end if;
  if p_fecha > public.jornada_actual(e) then raise exception 'La fecha no puede ser futura' using errcode = '22023'; end if;
  select * into v_ue from public.usuarios_empresas where id_empresa = e and id_usuario = p_id_usuario;
  if not found then raise exception 'La persona no es parte de la empresa' using errcode = 'P0002'; end if;
  if not (v_ue.rol in ('Dueño', 'Admin') or p_id_sucursal = any(v_ue.sucursales)) then
    raise exception 'Esa persona no tiene acceso a esta sucursal' using errcode = '22023'; end if;
  insert into public.cierres_habilitaciones (id_empresa, id_sucursal, fecha, id_usuario, motivo, creado_por, vence_en)
  values (e, p_id_sucursal, p_fecha, p_id_usuario, left(trim(p_motivo), 300), auth.uid(),
          now() + make_interval(hours => least(greatest(coalesce(p_horas, 24), 1), 168)))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.habilitar_cierre(uuid, date, uuid, text, int) from public, anon;
grant execute on function public.habilitar_cierre(uuid, date, uuid, text, int) to authenticated;

-- Resumen del día: "cerrado" se refiere al cierre vigente
do $$
declare d text;
begin
  select pg_get_functiondef('public.resumen_dia_pos(uuid, date)'::regprocedure) into d;
  if position('fecha = p_fecha and vigente' in d) = 0 then
    d := replace(d, 'exists (select 1 from public.cierres_dia where id_sucursal = p_id_sucursal and fecha = p_fecha)',
                    'exists (select 1 from public.cierres_dia where id_sucursal = p_id_sucursal and fecha = p_fecha and vigente)');
    if position('fecha = p_fecha and vigente' in d) = 0 then raise exception 'resumen_dia_pos: no se encontró el texto esperado'; end if;
    execute d;
  end if;
end $$;

-- cerrar_dia: jornada, permiso, plazo, correcciones con versión
do $$
declare d text; n int;
begin
  select pg_get_functiondef('public.cerrar_dia(uuid, date, text, text, text, jsonb, numeric, jsonb)'::regprocedure) into d;

  d := replace(d, 'p_otros jsonb DEFAULT ''[]''::jsonb)', 'p_otros jsonb DEFAULT ''[]''::jsonb, p_motivo text DEFAULT NULL::text)');
  d := replace(d, 'v_otros_total numeric := 0;',
    'v_otros_total numeric := 0; v_prev public.cierres_dia%rowtype; v_hab public.cierres_habilitaciones%rowtype; v_corr boolean; v_lim timestamptz;');
  d := replace(d, 'v_hoy := (now() at time zone v_tz)::date;', 'v_hoy := public.jornada_actual(e);');

  d := replace(d,
'  if exists (select 1 from public.cierres_dia where id_sucursal = p_id_sucursal and fecha = p_fecha) then
    raise exception ''Ese día ya está cerrado para esta sucursal'' using errcode = ''22023'';
  end if;',
'  if not public.tengo_permiso(e, ''ventas_cierre'') then
    raise exception ''No tienes permiso para cerrar caja'' using errcode = ''42501'';
  end if;
  select * into v_prev from public.cierres_dia where id_sucursal = p_id_sucursal and fecha = p_fecha and vigente for update;
  select * into v_hab from public.cierres_habilitaciones
   where id_sucursal = p_id_sucursal and fecha = p_fecha and id_usuario = auth.uid() and usado_en is null and vence_en > now()
   order by created_at desc limit 1;
  v_corr := public.tengo_permiso(e, ''ventas_corregir_cierre'');
  if v_prev.id is not null then
    if not v_corr and v_hab.id is null then
      raise exception ''Este día ya está cerrado. Para corregirlo, pide a un Administrador que te habilite.'' using errcode = ''42501'';
    end if;
    if nullif(trim(p_motivo), '''') is null and v_hab.id is null then
      raise exception ''Escribe el motivo de la corrección'' using errcode = ''22023'';
    end if;
  else
    v_lim := public.limite_cierre(e, p_fecha);
    if v_lim is not null and now() > v_lim and not v_corr and v_hab.id is null then
      raise exception ''El plazo para cerrar este día venció. Pide a un Administrador que te habilite.'' using errcode = ''42501'';
    end if;
  end if;');

  d := replace(d,
'  insert into public.cierres_dia (id_empresa, id_sucursal, fecha, modo, responsable, comentario, total_dia_declarado, desglose, totales, cuadrado, cerrado_por, otros_cobros)
  values (e, p_id_sucursal, p_fecha, p_modo, left(trim(p_responsable),80), left(p_comentario,2000),
          case when p_modo = ''MANUAL'' then p_total_dia end, v_desglose, v_totales, v_cuadrado, auth.uid(), v_otros)
  returning id into v_id;',
'  if v_prev.id is not null then update public.cierres_dia set vigente = false where id = v_prev.id; end if;
  insert into public.cierres_dia (id_empresa, id_sucursal, fecha, modo, responsable, comentario, total_dia_declarado, desglose, totales, cuadrado, cerrado_por, otros_cobros,
                                  version, motivo_correccion, id_habilitacion)
  values (e, p_id_sucursal, p_fecha, p_modo, left(trim(p_responsable),80), left(p_comentario,2000),
          case when p_modo = ''MANUAL'' then p_total_dia end, v_desglose, v_totales, v_cuadrado, auth.uid(), v_otros,
          coalesce(v_prev.version, 0) + 1,
          case when v_prev.id is not null then left(coalesce(nullif(trim(p_motivo), ''''), v_hab.motivo), 300) end,
          v_hab.id)
  returning id into v_id;
  if v_prev.id is not null then update public.cierres_dia set reemplazado_por = v_id where id = v_prev.id; end if;
  if v_hab.id is not null then update public.cierres_habilitaciones set usado_en = now() where id = v_hab.id; end if;');

  if position('p_motivo text DEFAULT NULL' in d) = 0 or position('v_prev public.cierres_dia' in d) = 0
     or position('jornada_actual(e)' in d) = 0 or position('tengo_permiso(e, ''ventas_cierre'')' in d) = 0
     or position('coalesce(v_prev.version, 0) + 1' in d) = 0 then
    raise exception 'cerrar_dia: no se pudo adaptar la función (texto inesperado)';
  end if;

  drop function public.cerrar_dia(uuid, date, text, text, text, jsonb, numeric, jsonb);
  execute d;
end $$;
revoke all on function public.cerrar_dia(uuid, date, text, text, text, jsonb, numeric, jsonb, text) from public, anon;
grant execute on function public.cerrar_dia(uuid, date, text, text, text, jsonb, numeric, jsonb, text) to authenticated;

-- Hora de corte (Dueño/Admin)
create or replace function public.guardar_hora_corte(p_id_empresa uuid, p_hora time)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null or not public.es_admin_de_empresa(p_id_empresa) then
    raise exception 'Solo Dueños y Administradores pueden cambiar la hora de corte' using errcode = '42501'; end if;
  if p_hora is null or p_hora > '12:00' then raise exception 'La hora de corte debe estar entre 00:00 y 12:00' using errcode = '22023'; end if;
  update public.empresas set hora_corte = p_hora where id = p_id_empresa;
end $$;
revoke all on function public.guardar_hora_corte(uuid, time) from public, anon;
grant execute on function public.guardar_hora_corte(uuid, time) to authenticated;

-- Exportación e historial: solo la versión vigente; el historial respeta el alcance del rol
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = '_export_cierres_filas';
  if d is not null and position('c.vigente' in d) = 0 then
    d := replace(d, 'where c.id_sucursal = p_id_sucursal and c.fecha between p_desde and p_hasta',
                    'where c.id_sucursal = p_id_sucursal and c.fecha between p_desde and p_hasta and c.vigente');
    if position('c.vigente' in d) = 0 then raise exception '_export_cierres_filas: texto inesperado'; end if;
    execute d;
  end if;

  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'historial_unificado';
  if d is not null and position('d.vigente' in d) = 0 then
    d := replace(d, 'where ''cierre'' = any(v_tipos) and d.id_empresa = p_id_empresa',
                    'where ''cierre'' = any(v_tipos) and d.id_empresa = p_id_empresa and d.vigente
       and public.puede_usar_sucursal(d.id_sucursal) and public.cierre_en_alcance(d.id_empresa, d.id_sucursal, d.fecha)');
    if position('d.vigente' in d) = 0 then raise exception 'historial_unificado: texto inesperado'; end if;
    execute d;
  end if;
end $$;
