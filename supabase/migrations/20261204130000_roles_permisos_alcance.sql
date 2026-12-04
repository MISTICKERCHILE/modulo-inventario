-- ============================================================================
-- Roles y permisos de verdad
-- * Catálogo único de permisos (módulos, pantallas y acciones), en la base.
-- * Cualquier rol de la empresa se puede asignar a una persona.
-- * Cada rol tiene un alcance en el tiempo: historial visible y plazo para cerrar.
-- * El Dueño siempre tiene todo.
-- ============================================================================

create table if not exists public.permisos_catalogo (
  clave       text primary key,
  modulo      text not null,
  tipo        text not null check (tipo in ('modulo', 'pantalla', 'accion')),
  nombre      text not null,
  descripcion text,
  vista       text,          -- pantalla de la app que protege (cambiarVista)
  funcion     text,          -- función de Ventas de la que depende (Funciones de Ventas)
  orden       int not null default 0
);
alter table public.permisos_catalogo enable row level security;
drop policy if exists lectura on public.permisos_catalogo;
create policy lectura on public.permisos_catalogo for select to authenticated using (true);

insert into public.permisos_catalogo (clave, modulo, tipo, nombre, descripcion, vista, funcion, orden) values
  -- Ventas
  ('ventas',                 'ventas', 'modulo',   'Ventas', null, 'dashboard_ventas', null, 100),
  ('ventas_pos',             'ventas', 'pantalla', 'Punto de Venta (POS)', 'Abrir caja y vender.', 'ventas', 'pos', 101),
  ('ventas_cierre',          'ventas', 'pantalla', 'Cierre del día', 'Cuadrar la caja de sus sucursales.', 'cierre_dia', null, 102),
  ('ventas_cxc',             'ventas', 'pantalla', 'Cobros', 'Cuentas por cobrar, notas y convenios.', 'cuentas_cobrar', 'cobros', 103),
  ('ventas_historial',       'ventas', 'pantalla', 'Historial', 'Ventas y cierres anteriores.', 'historial', null, 104),
  ('ventas_ranking',         'ventas', 'pantalla', 'Laboratorio y Ranking', 'Análisis de ventas.', 'ranking', null, 105),
  ('ventas_monitoreo',       'ventas', 'pantalla', 'Mesa de monitoreo', 'Paneles de indicadores.', 'monitoreo', 'monitoreo', 106),
  ('ventas_agenda',          'ventas', 'pantalla', 'Agenda de trabajo', 'Pedidos, reservas e instalaciones.', 'agenda', 'agenda', 107),
  ('ventas_cotizaciones',    'ventas', 'pantalla', 'Cotizaciones', 'Preparar y enviar cotizaciones.', 'cotizaciones', 'cotizaciones', 108),
  ('ventas_importar',        'ventas', 'pantalla', 'Importar ventas', 'Subir ventas de otro sistema.', 'importar_ventas', 'importacion', 109),
  ('ventas_descargas',       'ventas', 'pantalla', 'Descargas', 'Exportar ventas y cierres.', 'descargas', 'descargas', 110),
  ('ventas_descuentos',      'ventas', 'accion',   'Aplicar descuentos', 'En el POS.', null, 'pos', 120),
  ('ventas_anular',          'ventas', 'accion',   'Anular ventas', null, null, 'pos', 121),
  ('ventas_corregir_cierre', 'ventas', 'accion',   'Corregir cierres', 'Corregir un cierre guardado o habilitar a otra persona para hacerlo.', null, null, 122),
  -- Compras
  ('compras',                'compras', 'modulo',   'Compras', null, 'compras', null, 200),
  ('compras_gastos',         'compras', 'pantalla', 'Facturas y gastos', null, 'compras_gastos', null, 201),
  ('compras_pagar',          'compras', 'pantalla', 'Por pagar', null, 'compras_pagar', null, 202),
  ('compras_conciliacion',   'compras', 'pantalla', 'Conciliación', null, 'compras_conciliacion', null, 203),
  ('compras_proyeccion',     'compras', 'pantalla', 'Proyección y presupuesto', null, 'compras_proyeccion', null, 204),
  ('compras_cuentas',        'compras', 'pantalla', 'Cuentas y tarjetas', null, 'compras_cuentas', null, 205),
  ('compras_organizacion',   'compras', 'pantalla', 'Organización', 'Razones sociales, sucursales y centros de costo.', 'compras_organizacion', null, 206),
  ('compras_categorias',     'compras', 'pantalla', 'Categorías de gasto', null, 'compras_categorias', null, 207),
  ('compras_registrar_pagos','compras', 'accion',   'Registrar pagos a proveedores', null, null, null, 220),
  -- Inventario
  ('inventario',             'inventario', 'modulo',   'Inventario', null, 'dashboard', null, 300),
  ('inventario_stock',       'inventario', 'pantalla', 'Stock actual', null, 'inventario', null, 301),
  ('inventario_pedidos',     'inventario', 'pantalla', 'Pedidos a proveedores', null, 'pedidos', null, 302),
  ('inventario_movimientos', 'inventario', 'pantalla', 'Movimientos', null, 'movimientos', null, 303),
  ('inventario_recetas',     'inventario', 'pantalla', 'Recetas', null, 'recetas', null, 304),
  ('inventario_ajustes',     'inventario', 'accion',   'Ajustar stock', null, null, null, 320),
  -- Personas
  ('personas',               'personas', 'modulo',   'Personas', null, 'dashboard_personas', null, 400),
  ('hr_calendario',          'personas', 'pantalla', 'Calendario y turnos', null, 'hr_calendario', null, 401),
  ('hr_colaboradores',       'personas', 'pantalla', 'Colaboradores', null, 'hr_colaboradores', null, 402),
  ('hr_documentos',          'personas', 'pantalla', 'Documentos', null, 'hr_documentos', null, 403),
  ('hr_formacion',           'personas', 'pantalla', 'Formación', null, 'hr_formacion', null, 404),
  ('hr_solicitudes',         'personas', 'pantalla', 'Solicitudes', null, 'hr_solicitudes', null, 405),
  ('personas_sueldos',       'personas', 'accion',   'Ver sueldos', null, null, null, 420),
  -- Reportes
  ('reportes',               'reportes', 'modulo',   'Reportes globales', null, 'reportes', null, 500),
  ('reportes_valorizacion',  'reportes', 'pantalla', 'Valorización', null, null, null, 501),
  ('reportes_kardex',        'reportes', 'pantalla', 'Kardex', null, null, null, 502),
  ('reportes_historial',     'reportes', 'pantalla', 'Historial de compras', null, null, null, 503),
  -- Catálogos
  ('catalogos',              'catalogos', 'modulo',   'Catálogos', null, 'catalogos', null, 600),
  ('catalogos_productos',    'catalogos', 'pantalla', 'Productos', null, 'productos', null, 601),
  ('catalogos_categorias',   'catalogos', 'pantalla', 'Categorías y unidades', null, null, null, 602),
  ('catalogos_proveedores',  'catalogos', 'pantalla', 'Proveedores', null, null, null, 603),
  ('catalogos_sucursales',   'catalogos', 'pantalla', 'Sucursales y ubicaciones', null, null, null, 604),
  ('catalogos_clientes',     'catalogos', 'pantalla', 'Clientes', null, null, null, 605),
  -- Administración
  ('admin',                  'admin', 'modulo',   'Administración', null, null, null, 700),
  ('admin_empresa',          'admin', 'pantalla', 'Parámetros de la empresa', 'Formas de pago, funciones, roles y ajustes.', 'parametros', null, 701),
  ('admin_seguridad',        'admin', 'pantalla', 'Empresas y accesos', 'Invitar personas, roles y sucursales.', 'empresas', null, 702)
on conflict (clave) do update set modulo = excluded.modulo, tipo = excluded.tipo, nombre = excluded.nombre,
  descripcion = excluded.descripcion, vista = excluded.vista, funcion = excluded.funcion, orden = excluded.orden;

-- Alcance en el tiempo, por rol
alter table public.roles add column if not exists historial_modo text not null default 'todo';
alter table public.roles add column if not exists historial_valor int;
alter table public.roles add column if not exists plazo_cierre_horas int;
alter table public.roles drop constraint if exists roles_historial_modo_check;
alter table public.roles add constraint roles_historial_modo_check check (historial_modo in ('todo', 'dias', 'registros'));
alter table public.invitaciones add column if not exists id_rol uuid references public.roles(id) on delete set null;

-- Permisos que ya existían: los roles conservan lo que veían.
-- Las pantallas nuevas de un módulo quedan encendidas si el rol ya tenía ese módulo.
insert into public.permisos_roles (id_rol, modulo, puede_ver)
select r.id, c.clave, true
  from public.roles r
  join public.permisos_catalogo c on c.tipo <> 'modulo' and c.clave not in ('ventas_corregir_cierre', 'personas_sueldos')
 where exists (select 1 from public.permisos_roles p where p.id_rol = r.id and p.modulo = c.modulo and p.puede_ver)
   and not exists (select 1 from public.permisos_roles p where p.id_rol = r.id and p.modulo = c.clave);
-- Personas no estaba en la matriz y todos lo veían: se mantiene así
insert into public.permisos_roles (id_rol, modulo, puede_ver)
select r.id, c.clave, true
  from public.roles r join public.permisos_catalogo c on c.modulo = 'personas' and c.clave <> 'personas_sueldos'
 where not exists (select 1 from public.permisos_roles p where p.id_rol = r.id and p.modulo = c.clave);
-- Admin: todo encendido (editable)
insert into public.permisos_roles (id_rol, modulo, puede_ver)
select r.id, c.clave, true
  from public.roles r cross join public.permisos_catalogo c
 where r.nombre = 'Admin'
   and not exists (select 1 from public.permisos_roles p where p.id_rol = r.id and p.modulo = c.clave);
-- Un solo registro por rol y permiso
delete from public.permisos_roles a using public.permisos_roles b
 where a.id_rol = b.id_rol and a.modulo = b.modulo and a.ctid < b.ctid;
create unique index if not exists permisos_roles_rol_modulo on public.permisos_roles (id_rol, modulo);

-- ---------------------------------------------------------------------------
-- Consultas
-- ---------------------------------------------------------------------------
create or replace function public.mis_permisos(p_id_empresa uuid)
returns setof text
language sql stable security definer
set search_path to 'public'
as $$
  select c.clave
    from public.permisos_catalogo c
    join public.usuarios_empresas ue on ue.id_empresa = p_id_empresa and ue.id_usuario = auth.uid()
   where ue.rol = 'Dueño'
      or exists (select 1 from public.permisos_roles p
                  where p.id_rol = ue.id_rol and p.modulo = c.clave and p.puede_ver)
         and (c.tipo = 'modulo'
              or exists (select 1 from public.permisos_roles pm
                          where pm.id_rol = ue.id_rol and pm.modulo = c.modulo and pm.puede_ver));
$$;

create or replace function public.tengo_permiso(p_id_empresa uuid, p_clave text)
returns boolean
language sql stable security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.mis_permisos(p_id_empresa) x where x = p_clave);
$$;

create or replace function public.mi_alcance(p_id_empresa uuid)
returns jsonb
language sql stable security definer
set search_path to 'public'
as $$
  select case when ue.rol = 'Dueño' or r.id is null
              then jsonb_build_object('historial_modo', 'todo', 'historial_valor', null, 'plazo_cierre_horas', null)
              else jsonb_build_object('historial_modo', r.historial_modo, 'historial_valor', r.historial_valor,
                                      'plazo_cierre_horas', r.plazo_cierre_horas) end
    from public.usuarios_empresas ue
    left join public.roles r on r.id = ue.id_rol
   where ue.id_empresa = p_id_empresa and ue.id_usuario = auth.uid();
$$;

revoke all on function public.mis_permisos(uuid) from public, anon;
revoke all on function public.tengo_permiso(uuid, text) from public, anon;
revoke all on function public.mi_alcance(uuid) from public, anon;
grant execute on function public.mis_permisos(uuid) to authenticated;
grant execute on function public.tengo_permiso(uuid, text) to authenticated;
grant execute on function public.mi_alcance(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Guardar un rol: permisos + alcance (Dueño/Admin; el rol Dueño no se edita)
-- ---------------------------------------------------------------------------
create or replace function public.guardar_rol(
  p_id_rol uuid, p_claves text[],
  p_historial_modo text default 'todo', p_historial_valor int default null, p_plazo_cierre_horas int default null)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare r public.roles%rowtype;
begin
  select * into r from public.roles where id = p_id_rol;
  if not found then raise exception 'Rol no encontrado' using errcode = 'P0002'; end if;
  if auth.uid() is null or not public.es_admin_de_empresa(r.id_empresa) then
    raise exception 'Solo Dueños y Administradores pueden editar roles' using errcode = '42501';
  end if;
  if r.nombre = 'Dueño' then raise exception 'El Dueño siempre tiene acceso total' using errcode = '22023'; end if;
  if p_historial_modo not in ('todo', 'dias', 'registros') then raise exception 'Historial no válido' using errcode = '22023'; end if;
  if p_historial_modo <> 'todo' and coalesce(p_historial_valor, 0) < 1 then
    raise exception 'Indica cuántos días o registros puede ver' using errcode = '22023'; end if;
  if p_plazo_cierre_horas is not null and p_plazo_cierre_horas < 0 then
    raise exception 'El plazo no puede ser negativo' using errcode = '22023'; end if;

  update public.roles
     set historial_modo = p_historial_modo,
         historial_valor = case when p_historial_modo = 'todo' then null else p_historial_valor end,
         plazo_cierre_horas = p_plazo_cierre_horas
   where id = p_id_rol;

  insert into public.permisos_roles (id_rol, modulo, puede_ver)
  select p_id_rol, c.clave, c.clave = any(coalesce(p_claves, '{}'))
    from public.permisos_catalogo c
  on conflict (id_rol, modulo) do update set puede_ver = excluded.puede_ver;
end $$;
revoke all on function public.guardar_rol(uuid, text[], text, int, int) from public, anon;
grant execute on function public.guardar_rol(uuid, text[], text, int, int) to authenticated;

create or replace function public.crear_rol(p_id_empresa uuid, p_nombre text)
returns uuid
language plpgsql security definer
set search_path to 'public'
as $$
declare v_id uuid; v_nombre text := left(trim(coalesce(p_nombre, '')), 60);
begin
  if auth.uid() is null or not public.es_admin_de_empresa(p_id_empresa) then
    raise exception 'Solo Dueños y Administradores pueden crear roles' using errcode = '42501'; end if;
  if v_nombre = '' then raise exception 'Escribe un nombre para el rol' using errcode = '22023'; end if;
  if exists (select 1 from public.roles where id_empresa = p_id_empresa and lower(nombre) = lower(v_nombre)) then
    raise exception 'Ya existe un rol con ese nombre' using errcode = '23505'; end if;
  insert into public.roles (id_empresa, nombre, es_predeterminado) values (p_id_empresa, v_nombre, false) returning id into v_id;
  return v_id;
end $$;

create or replace function public.eliminar_rol(p_id_rol uuid)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare r public.roles%rowtype;
begin
  select * into r from public.roles where id = p_id_rol;
  if not found then return; end if;
  if auth.uid() is null or not public.es_admin_de_empresa(r.id_empresa) then
    raise exception 'Solo Dueños y Administradores pueden eliminar roles' using errcode = '42501'; end if;
  if r.nombre in ('Dueño', 'Admin', 'Colaborador') then
    raise exception 'Los roles base no se pueden eliminar' using errcode = '22023'; end if;
  if exists (select 1 from public.usuarios_empresas where id_rol = p_id_rol) then
    raise exception 'Hay personas con este rol. Cámbiales el rol antes de eliminarlo.' using errcode = '22023'; end if;
  delete from public.roles where id = p_id_rol;
end $$;
revoke all on function public.crear_rol(uuid, text) from public, anon;
revoke all on function public.eliminar_rol(uuid) from public, anon;
grant execute on function public.crear_rol(uuid, text) to authenticated;
grant execute on function public.eliminar_rol(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Asignar un rol a una persona
-- ---------------------------------------------------------------------------
-- El trigger ya no pisa un id_rol elegido a mano
create or replace function public.trg_membresia_rol()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if tg_op = 'INSERT' and new.id_rol is not null then return new; end if;
  if tg_op = 'UPDATE' and (new.rol is not distinct from old.rol or new.id_rol is distinct from old.id_rol) then return new; end if;
  perform public.crear_roles_predeterminados(new.id_empresa);
  new.id_rol := public.rol_id_para(new.id_empresa, new.rol);
  return new;
end;
$function$;

create or replace function public.asignar_rol_miembro(p_id_empresa uuid, p_id_usuario uuid, p_id_rol uuid)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare v_rol public.roles%rowtype; v_actual text;
begin
  if auth.uid() is null or not public.es_admin_de_empresa(p_id_empresa) then
    raise exception 'Solo Dueños y Administradores pueden cambiar roles' using errcode = '42501'; end if;
  select rol into v_actual from public.usuarios_empresas where id_empresa = p_id_empresa and id_usuario = p_id_usuario;
  if v_actual is null then raise exception 'La persona no es parte de la empresa' using errcode = 'P0002'; end if;
  if v_actual = 'Dueño' then raise exception 'El rol del Dueño no se cambia' using errcode = '22023'; end if;
  select * into v_rol from public.roles where id = p_id_rol and id_empresa = p_id_empresa;
  if not found then raise exception 'Rol no válido' using errcode = '22023'; end if;
  if v_rol.nombre = 'Dueño' then raise exception 'No se puede asignar el rol Dueño' using errcode = '22023'; end if;
  update public.usuarios_empresas
     set id_rol = v_rol.id, rol = case when v_rol.nombre = 'Admin' then 'Admin' else 'Operador' end
   where id_empresa = p_id_empresa and id_usuario = p_id_usuario;
end $$;
revoke all on function public.asignar_rol_miembro(uuid, uuid, uuid) from public, anon;
grant execute on function public.asignar_rol_miembro(uuid, uuid, uuid) to authenticated;

-- Equipo: incluye el rol asignado
drop function if exists public.listar_equipo_empresa(uuid);
create function public.listar_equipo_empresa(p_id_empresa uuid)
returns table(id uuid, id_usuario uuid, nombre text, apellido text, email text, rol text, sucursales uuid[], id_rol uuid, nombre_rol text)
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
         p.apellido::text, u.email::text, ue.rol::text, ue.sucursales, ue.id_rol, r.nombre::text
  from public.usuarios_empresas ue
  join auth.users u on u.id = ue.id_usuario
  left join public.perfiles p on p.id_usuario = ue.id_usuario
  left join public.roles r on r.id = ue.id_rol
  where ue.id_empresa = p_id_empresa
  order by case ue.rol when 'Dueño' then 0 when 'Admin' then 1 else 2 end, 3;
end;
$function$;
revoke all on function public.listar_equipo_empresa(uuid) from public, anon;
grant execute on function public.listar_equipo_empresa(uuid) to authenticated;

-- Invitar con cualquier rol de la empresa
drop function if exists public.crear_invitacion(uuid, text, text, uuid[]);
create function public.crear_invitacion(p_id_empresa uuid, p_email text, p_rol text, p_sucursales uuid[] default '{}', p_id_rol uuid default null)
returns uuid
language plpgsql security definer
set search_path to 'public'
as $function$
declare
  v_email text := lower(trim(p_email));
  v_nombre text;
  v_id uuid;
  v_rol public.roles%rowtype;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión' using errcode = '42501'; end if;
  if not public.es_admin_de_empresa(p_id_empresa) then
    raise exception 'Solo Dueños y Administradores pueden invitar' using errcode = '42501'; end if;
  if p_id_rol is not null then
    select * into v_rol from public.roles where id = p_id_rol and id_empresa = p_id_empresa;
    if not found or v_rol.nombre = 'Dueño' then raise exception 'Rol no válido' using errcode = '22023'; end if;
    p_rol := case when v_rol.nombre = 'Admin' then 'Admin' else 'Operador' end;
  elsif p_rol not in ('Operador', 'Admin') then
    raise exception 'Rol no permitido: %', p_rol using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Correo inválido' using errcode = '22023'; end if;
  if exists (select 1 from public.usuarios_empresas ue join auth.users u on u.id = ue.id_usuario
             where ue.id_empresa = p_id_empresa and lower(u.email) = v_email) then
    raise exception 'Este usuario ya es parte de la empresa' using errcode = '23505'; end if;
  if exists (select 1 from public.invitaciones where id_empresa = p_id_empresa
             and lower(email_invitado) = v_email and estado = 'Pendiente') then
    raise exception 'Ya existe una invitación pendiente para este correo' using errcode = '23505'; end if;
  select nombre into v_nombre from public.empresas where id = p_id_empresa;
  insert into public.invitaciones (id_empresa, nombre_empresa, email_invitado, rol, estado, invitado_por, sucursales, id_rol)
  values (p_id_empresa, v_nombre, v_email, p_rol, 'Pendiente', auth.uid(),
          public._sucursales_validas(p_id_empresa, p_sucursales), p_id_rol)
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.crear_invitacion(uuid, text, text, uuid[], uuid) from public, anon;
grant execute on function public.crear_invitacion(uuid, text, text, uuid[], uuid) to authenticated;

do $$
declare d text;
begin
  select pg_get_functiondef('public.aceptar_invitacion(uuid, jsonb)'::regprocedure) into d;
  if position('v_inv.id_rol' in d) = 0 then
    d := replace(d,
      'insert into public.usuarios_empresas (id_usuario, id_empresa, nombre_empresa, rol, sucursales)
    values (v_uid, v_inv.id_empresa, v_inv.nombre_empresa, v_inv.rol, coalesce(v_inv.sucursales, ''{}''));',
      'insert into public.usuarios_empresas (id_usuario, id_empresa, nombre_empresa, rol, sucursales, id_rol)
    values (v_uid, v_inv.id_empresa, v_inv.nombre_empresa, v_inv.rol, coalesce(v_inv.sucursales, ''{}''), v_inv.id_rol);');
    if position('v_inv.id_rol' in d) = 0 then raise exception 'aceptar_invitacion: no se encontró el insert esperado'; end if;
    execute d;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Roles sugeridos para empresas nuevas (y para las que aún no los tienen)
-- ---------------------------------------------------------------------------
create or replace function public.crear_roles_sugeridos(p_id_empresa uuid)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare v_id uuid; s record;
begin
  for s in select * from (values
      ('Cajero',        array['ventas','ventas_pos','ventas_cierre'], 'registros', 4, 19),
      ('Jefe de local', array['ventas','ventas_pos','ventas_cierre','ventas_cxc','ventas_historial','ventas_descuentos',
                              'inventario','inventario_stock','inventario_pedidos','inventario_movimientos','inventario_ajustes',
                              'personas','hr_calendario','hr_solicitudes'], 'dias', 90, null),
      ('Contador',      array['ventas','ventas_cxc','ventas_historial','ventas_descargas',
                              'compras','compras_gastos','compras_pagar','compras_conciliacion','compras_proyeccion','compras_cuentas','compras_categorias','compras_registrar_pagos',
                              'reportes','reportes_valorizacion','reportes_kardex','reportes_historial'], 'todo', null, null)
    ) as t(nombre, claves, modo, valor, plazo)
  loop
    if exists (select 1 from public.roles where id_empresa = p_id_empresa and lower(nombre) = lower(s.nombre)) then continue; end if;
    insert into public.roles (id_empresa, nombre, es_predeterminado, historial_modo, historial_valor, plazo_cierre_horas)
    values (p_id_empresa, s.nombre, false, s.modo, s.valor, s.plazo) returning id into v_id;
    insert into public.permisos_roles (id_rol, modulo, puede_ver)
    select v_id, c.clave, c.clave = any(s.claves) from public.permisos_catalogo c;
  end loop;
end $$;
revoke all on function public.crear_roles_sugeridos(uuid) from public, anon, authenticated;

-- Roles base de una empresa nueva, con el catálogo completo
create or replace function public.crear_roles_predeterminados(p_id_empresa uuid)
returns void
language plpgsql security definer
set search_path to 'public'
as $function$
declare v_admin uuid; v_colab uuid;
begin
  if exists (select 1 from public.roles where id_empresa = p_id_empresa) then return; end if;
  insert into public.roles (id_empresa, nombre, es_predeterminado) values (p_id_empresa, 'Dueño', true);
  insert into public.roles (id_empresa, nombre, es_predeterminado) values (p_id_empresa, 'Admin', true) returning id into v_admin;
  insert into public.roles (id_empresa, nombre, es_predeterminado) values (p_id_empresa, 'Colaborador', true) returning id into v_colab;
  -- Admin: todo. Colaborador: lo operativo (sin administración, compras, recetas ni corregir cierres)
  insert into public.permisos_roles (id_rol, modulo, puede_ver)
  select v_admin, c.clave, true from public.permisos_catalogo c;
  insert into public.permisos_roles (id_rol, modulo, puede_ver)
  select v_colab, c.clave,
         c.modulo not in ('admin', 'compras') and c.clave not in ('inventario_recetas', 'ventas_corregir_cierre')
    from public.permisos_catalogo c;
  perform public.crear_roles_sugeridos(p_id_empresa);
end;
$function$;

-- Todas las empresas existentes reciben los roles sugeridos (los pueden editar o borrar)
select public.crear_roles_sugeridos(id) from public.empresas;
