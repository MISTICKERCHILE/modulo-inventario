-- Crear empresa desde "Administración de Empresas" con formulario completo.
-- Antes solo recibía el nombre y dejaba país, RUT, giro y casa matriz vacíos.
-- Ahora:
--   * recibe razón social, RUT, país, nombre comercial, giro y nombre de la casa matriz
--   * rechaza un RUT ya registrado en otra empresa
--   * completa la razón social principal (la crea el trigger trg_razon_social_principal)
--   * amarra la casa matriz a esa razón social
--   * el nombre que se ve en el selector de empresas es el nombre comercial

drop function if exists public.crear_empresa(text, text, text, text);

create or replace function public.crear_empresa(
  p_nombre text,
  p_rut text default null,
  p_pais text default null,
  p_nombre_comercial text default null,
  p_giro text default null,
  p_nombre_matriz text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
  v_rut text := nullif(upper(regexp_replace(coalesce(p_rut, ''), '[\.\-\s]', '', 'g')), '');
  v_comercial text := coalesce(nullif(trim(p_nombre_comercial), ''), trim(p_nombre));
  v_rs uuid;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión' using errcode = '42501';
  end if;
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'La razón social es obligatoria' using errcode = '22023';
  end if;
  if v_rut is not null and exists (
       select 1 from public.empresas where rut_o_identificacion = v_rut
       union all
       select 1 from public.razones_sociales where rut = v_rut) then
    raise exception 'Ya existe una empresa registrada con el RUT %', v_rut using errcode = '23505';
  end if;

  insert into public.empresas (nombre, rut_o_identificacion, pais, nombre_comercial, configuracion)
  values (
    trim(p_nombre), v_rut, nullif(trim(p_pais), ''), v_comercial,
    '{"operador":{"recetas":true,"reportes":true,"catalogos":true}}'::jsonb
  )
  returning id into v_id;

  -- La razón social principal la crea el trigger; le sumamos el giro
  update public.razones_sociales
     set giro = nullif(trim(p_giro), '')
   where id_empresa = v_id and principal
  returning id into v_rs;

  insert into public.sucursales (id_empresa, nombre, direccion, nombre_comercial, id_razon_social)
  values (v_id, coalesce(nullif(trim(p_nombre_matriz), ''), 'Casa Matriz'),
          'Sin dirección registrada', v_comercial, v_rs);

  insert into public.usuarios_empresas (id_usuario, id_empresa, nombre_empresa, rol)
  values (v_uid, v_id, v_comercial, 'Dueño');

  return v_id;
end;
$function$;

revoke all on function public.crear_empresa(text, text, text, text, text, text) from public, anon;
grant execute on function public.crear_empresa(text, text, text, text, text, text) to authenticated;
