// ============================================================================
// LÓGICA DE PARÁMETROS Y PERMISOS (VERSIÓN 4.0 - LA DEFINITIVA)
// ============================================================================

// Roles: matriz construida desde el catálogo de permisos de la base (permisos_catalogo).
// Solo muestra los módulos contratados y las funciones de Ventas encendidas.
window.rolActivoId = null;
let hayCambiosSinGuardar = false;
const RP = { roles: [], catalogo: [], marcados: new Set() };
const rpEsc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RP_BASE = ['Dueño', 'Admin', 'Colaborador'];

window.cargarParametros = async function() {
    if (!window.miEmpresaId) return;

    cargarMetodosPagoParametros();
    if (typeof cargarDestinatariosResumen === 'function') cargarDestinatariosResumen();
    if (typeof cargarVisibilidadMonitoreo === 'function') cargarVisibilidadMonitoreo();
    cargarAjusteStock();
    if (typeof window.pintarFuncionesVentas === 'function') window.pintarFuncionesVentas();
    cargarHoraCorte();
    cargarVerificadores();

    try {
        const [{ data: roles }, { data: cat }] = await Promise.all([
            clienteSupabase.from('roles').select('*').eq('id_empresa', window.miEmpresaId).order('created_at', { ascending: true }),
            clienteSupabase.from('permisos_catalogo').select('*').order('orden')
        ]);
        RP.catalogo = cat || [];
        RP.roles = (roles || []).sort((x, y) => (RP_BASE.indexOf(x.nombre) + 1 || 9) - (RP_BASE.indexOf(y.nombre) + 1 || 9));
        dibujarListaRoles(RP.roles);
        const inicio = RP.roles.find(r => r.id === window.rolActivoId) || RP.roles.find(r => r.nombre === 'Admin') || RP.roles[0];
        if (inicio) seleccionarRol(inicio.id);
    } catch (err) {
        console.error("Error cargando panel:", err);
    }
};

function dibujarListaRoles(roles) {
    const listaHtml = document.getElementById('lista-roles-parametros');
    if (!listaHtml) return;
    listaHtml.innerHTML = roles.map(rol => `
        <li id="li-rol-${rol.id}" onclick="seleccionarRol('${rol.id}')" class="px-4 py-3 cursor-pointer flex justify-between items-center transition-colors bg-white hover:bg-slate-50 text-slate-700 border-l-4 border-transparent">
            <span class="text-sm font-semibold">${rpEsc(rol.nombre)}</span>
            ${RP_BASE.includes(rol.nombre) ? '' : '<span class="text-[10px] font-bold text-slate-400 uppercase">Propio</span>'}
        </li>`).join('');
}

// ¿El módulo está contratado? ¿La función de Ventas está encendida?
function rpModuloVisible(mod) {
    if (['reportes', 'catalogos', 'admin'].includes(mod)) return true;
    const sus = window.suscripcionesEmpresa || {};
    const activo = (m) => !sus[m] || sus[m].activo !== false;
    if (mod === 'compras') return activo('compras') || activo('inventario');
    return activo(mod);
}
const rpItemVisible = (c) => !c.funcion || typeof window.funcionVentasActiva !== 'function' || window.funcionVentasActiva(c.funcion);

window.seleccionarRol = async function(idRol) {
    const rol = RP.roles.find(r => r.id === idRol); if (!rol) return;
    window.rolActivoId = idRol;
    hayCambiosSinGuardar = false;
    document.getElementById('nombre-rol-activo').innerText = rol.nombre;
    document.querySelectorAll('#lista-roles-parametros li').forEach(li => {
        li.className = "px-4 py-3 cursor-pointer flex justify-between items-center transition-colors bg-white hover:bg-slate-50 text-slate-700 border-l-4 border-transparent";
    });
    const li = document.getElementById(`li-rol-${idRol}`);
    if (li) li.className = "px-4 py-3 cursor-pointer flex justify-between items-center transition-colors bg-slate-900 text-white border-l-4 border-emerald-500 shadow-sm";

    const esDueno = rol.nombre === 'Dueño';
    document.getElementById('btn-eliminar-rol').classList.toggle('hidden', RP_BASE.includes(rol.nombre));
    const btn = document.getElementById('btn-guardar-permisos');
    btn.innerText = esDueno ? 'Acceso total' : 'Guardar Cambios';
    actualizarBotonGuardar(esDueno);

    const cont = document.getElementById('contenedor-acordeon-permisos');
    if (esDueno) {
        cont.innerHTML = `<div class="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            El Dueño ve y puede hacer todo, siempre, en todas las sucursales y sin límite de tiempo. Así nadie se queda fuera de su propia empresa.</div>`;
        return;
    }
    const { data: permisos } = await clienteSupabase.from('permisos_roles').select('modulo, puede_ver').eq('id_rol', idRol);
    RP.marcados = new Set((permisos || []).filter(p => p.puede_ver).map(p => p.modulo));
    pintarMatrizRol(rol);
};

function pintarMatrizRol(rol) {
    const cont = document.getElementById('contenedor-acordeon-permisos');
    const modulos = RP.catalogo.filter(c => c.tipo === 'modulo' && rpModuloVisible(c.modulo));
    const toggle = (val, on, cls) => `<label class="relative inline-flex items-center cursor-pointer shrink-0">
        <input type="checkbox" value="${val}" ${on ? 'checked' : ''} class="sr-only peer ${cls}" onchange="rpCambio(this)">
        <div class="w-9 h-5 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full peer-checked:bg-slate-900 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all"></div></label>`;
    const fila = (c) => `<li class="py-2.5"><label class="flex items-center justify-between gap-3 cursor-pointer permiso-label">
            <span><span class="block text-sm text-slate-700">${rpEsc(c.nombre)}</span>${c.descripcion ? `<span class="block text-[11px] text-slate-400">${rpEsc(c.descripcion)}</span>` : ''}</span>
            <input type="checkbox" value="${c.clave}" data-modulo="${c.modulo}" ${RP.marcados.has(c.clave) ? 'checked' : ''} class="toggle-permiso w-4 h-4 accent-slate-900" onchange="rpCambio(this)"></label></li>`;

    const alc = rol.historial_modo || 'todo';
    const plazo = rol.plazo_cierre_horas;
    let html = `
    <div class="border border-slate-200 rounded-md">
        <div class="bg-slate-50 px-4 py-3 border-b border-slate-200">
            <p class="font-semibold text-sm text-slate-800">Alcance en el tiempo</p>
            <p class="text-[11px] text-slate-500">Cuánto hacia atrás ve esta persona y hasta cuándo puede cerrar caja.</p>
        </div>
        <div class="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
                <label class="block text-xs font-bold text-slate-500 mb-1">Historial de cierres que ve</label>
                <div class="flex gap-2">
                    <select id="rp-hist-modo" onchange="rpCambio(this)" class="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-md text-sm bg-white">
                        <option value="todo" ${alc === 'todo' ? 'selected' : ''}>Todo</option>
                        <option value="dias" ${alc === 'dias' ? 'selected' : ''}>Últimos días…</option>
                        <option value="registros" ${alc === 'registros' ? 'selected' : ''}>Últimos cierres…</option>
                    </select>
                    <input id="rp-hist-valor" type="number" min="1" max="3650" value="${rol.historial_valor || ''}" oninput="rpCambio(this)" class="${alc === 'todo' ? 'hidden' : ''} w-20 shrink-0 px-3 py-2 border border-slate-200 rounded-md text-sm text-right" placeholder="N">
                </div>
                <p class="text-[11px] text-slate-400 mt-1">Ej: "Últimos cierres: 4" muestra los 4 cierres más recientes de cada sucursal suya.</p>
            </div>
            <div>
                <label class="block text-xs font-bold text-slate-500 mb-1">Plazo para cerrar caja</label>
                <div class="flex gap-2">
                    <select id="rp-plazo-modo" onchange="rpCambio(this)" class="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-md text-sm bg-white">
                        <option value="libre" ${plazo == null ? 'selected' : ''}>Sin límite</option>
                        <option value="horas" ${plazo != null ? 'selected' : ''}>Con plazo (horas)…</option>
                    </select>
                    <input id="rp-plazo-horas" type="number" min="0" max="720" value="${plazo ?? 19}" oninput="rpCambio(this)" class="${plazo == null ? 'hidden' : ''} w-20 shrink-0 px-3 py-2 border border-slate-200 rounded-md text-sm text-right">
                </div>
                <p id="rp-plazo-ayuda" class="text-[11px] text-slate-400 mt-1"></p>
            </div>
        </div>
    </div>`;

    html += modulos.map(m => {
        const items = RP.catalogo.filter(c => c.modulo === m.modulo && c.tipo !== 'modulo' && rpItemVisible(c));
        const pantallas = items.filter(c => c.tipo === 'pantalla'), acciones = items.filter(c => c.tipo === 'accion');
        const on = RP.marcados.has(m.clave);
        return `
        <div class="border border-slate-200 rounded-md">
            <div class="bg-slate-50 px-4 py-3 flex items-center justify-between border-b border-slate-200">
                <p class="font-semibold text-sm text-slate-800">${rpEsc(m.nombre)}</p>
                ${toggle(m.clave, on, 'toggle-maestro')}
            </div>
            <div id="rp-mod-${m.modulo}" class="${on ? '' : 'opacity-40 pointer-events-none'} px-4">
                ${pantallas.length ? `<p class="pt-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Pantallas</p><ul class="divide-y divide-slate-100">${pantallas.map(fila).join('')}</ul>` : ''}
                ${acciones.length ? `<p class="pt-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Acciones</p><ul class="divide-y divide-slate-100 pb-1">${acciones.map(fila).join('')}</ul>` : ''}
            </div>
        </div>`;
    }).join('');
    cont.innerHTML = html;
    rpAyudaPlazo();
}

function rpAyudaPlazo() {
    const el = document.getElementById('rp-plazo-ayuda'); if (!el) return;
    if (document.getElementById('rp-plazo-modo').value === 'libre') { el.innerText = 'Puede cerrar cualquier día anterior.'; return; }
    const h = parseInt(document.getElementById('rp-plazo-horas').value) || 0;
    const corte = (document.getElementById('input-hora-corte')?.value || '05:00');
    const [hh, mm] = corte.split(':').map(Number);
    // La jornada del lunes termina el martes a la hora de corte; desde ahí corren las horas
    const total = hh * 60 + mm + h * 60;
    let offset = 1 + Math.floor(total / 1440), min = total % 1440;
    const dias = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    let texto;
    if (min === 0) texto = `hasta la medianoche del ${dias[(offset - 1) % 7]}`;
    else texto = `hasta el ${dias[offset % 7]} a las ${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    el.innerText = `Con corte a las ${corte}: la jornada del lunes la puede cerrar ${texto}. Después, solo si alguien lo habilita.`;
}

window.rpCambio = function (el) {
    if (el && el.classList.contains('toggle-maestro')) {
        document.getElementById('rp-mod-' + (RP.catalogo.find(c => c.clave === el.value) || {}).modulo)?.classList.toggle('opacity-40', !el.checked);
        document.getElementById('rp-mod-' + (RP.catalogo.find(c => c.clave === el.value) || {}).modulo)?.classList.toggle('pointer-events-none', !el.checked);
        // Al encender un módulo sin nada marcado, se marcan sus pantallas
        if (el.checked) {
            const hijos = document.querySelectorAll(`.toggle-permiso[data-modulo="${(RP.catalogo.find(c => c.clave === el.value) || {}).modulo}"]`);
            if (![...hijos].some(h => h.checked)) hijos.forEach(h => { if ((RP.catalogo.find(c => c.clave === h.value) || {}).tipo === 'pantalla') h.checked = true; });
        }
    }
    document.getElementById('rp-hist-valor')?.classList.toggle('hidden', document.getElementById('rp-hist-modo')?.value === 'todo');
    document.getElementById('rp-plazo-horas')?.classList.toggle('hidden', document.getElementById('rp-plazo-modo')?.value === 'libre');
    rpAyudaPlazo();
    hayCambiosSinGuardar = true;
    actualizarBotonGuardar();
};

function actualizarBotonGuardar(bloqueado) {
    const btn = document.getElementById('btn-guardar-permisos');
    if (!btn) return;
    const on = hayCambiosSinGuardar && !bloqueado;
    btn.disabled = !on;
    btn.classList.toggle('opacity-50', !on);
    btn.classList.toggle('cursor-not-allowed', !on);
}

window.guardarPermisosRol = async function() {
    const rol = RP.roles.find(r => r.id === window.rolActivoId);
    if (!rol || rol.nombre === 'Dueño') return;
    // Lo que no se muestra (módulos no contratados, funciones apagadas) conserva su valor
    const visibles = new Set([...document.querySelectorAll('.toggle-maestro, .toggle-permiso')].map(t => t.value));
    const claves = new Set([...RP.marcados].filter(k => !visibles.has(k)));
    document.querySelectorAll('.toggle-maestro, .toggle-permiso').forEach(t => { if (t.checked) claves.add(t.value); });

    const modo = document.getElementById('rp-hist-modo').value;
    const valor = modo === 'todo' ? null : parseInt(document.getElementById('rp-hist-valor').value) || null;
    if (modo !== 'todo' && !valor) return alert('Indica cuántos días o cierres puede ver.');
    const plazo = document.getElementById('rp-plazo-modo').value === 'libre' ? null : Math.max(0, parseInt(document.getElementById('rp-plazo-horas').value) || 0);

    const btn = document.getElementById('btn-guardar-permisos');
    btn.innerText = 'Guardando...'; btn.disabled = true;
    const { error } = await clienteSupabase.rpc('guardar_rol', {
        p_id_rol: rol.id, p_claves: [...claves], p_historial_modo: modo, p_historial_valor: valor, p_plazo_cierre_horas: plazo });
    btn.innerText = 'Guardar Cambios';
    if (error) { actualizarBotonGuardar(); return alert('No se pudo guardar: ' + error.message); }
    hayCambiosSinGuardar = false;
    Object.assign(rol, { historial_modo: modo, historial_valor: valor, plazo_cierre_horas: plazo });
    RP.marcados = claves;
    actualizarBotonGuardar();
    alert('Rol guardado. Los cambios se aplican la próxima vez que cada persona entre a la empresa.');
};

window.eliminarRolActivo = async function () {
    const rol = RP.roles.find(r => r.id === window.rolActivoId); if (!rol) return;
    if (!confirm(`¿Eliminar el rol "${rol.nombre}"?`)) return;
    const { error } = await clienteSupabase.rpc('eliminar_rol', { p_id_rol: rol.id });
    if (error) return alert(error.message);
    window.rolActivoId = null;
    window.cargarParametros();
};

window.abrirModalNuevoRol = () => document.getElementById('modal-nuevo-rol').classList.remove('hidden');
window.cerrarModalNuevoRol = () => document.getElementById('modal-nuevo-rol').classList.add('hidden');
window.guardarNuevoRol = async () => {
    const n = document.getElementById('input-nombre-rol').value.trim();
    if (!n) return;
    const { data, error } = await clienteSupabase.rpc('crear_rol', { p_id_empresa: window.miEmpresaId, p_nombre: n });
    if (error) return alert(error.message);
    document.getElementById('input-nombre-rol').value = '';
    cerrarModalNuevoRol();
    window.rolActivoId = data;
    window.cargarParametros();
};

// ---------- Hora de corte de la jornada ----------
async function cargarHoraCorte() {
    const inp = document.getElementById('input-hora-corte'); if (!inp) return;
    const { data } = await clienteSupabase.from('empresas').select('hora_corte').eq('id', window.miEmpresaId).maybeSingle();
    inp.value = String(data?.hora_corte || '05:00').slice(0, 5);
    rpAyudaPlazo();
}
window.guardarHoraCorte = async function () {
    const v = document.getElementById('input-hora-corte').value;
    if (!v) return alert('Elige una hora.');
    const { error } = await clienteSupabase.rpc('guardar_hora_corte', { p_id_empresa: window.miEmpresaId, p_hora: v });
    if (error) return alert('No se pudo guardar: ' + error.message);
    rpAyudaPlazo();
    alert('Hora de corte guardada.');
};

// ============================================================================
// LÓGICA DE MÉTODOS DE PAGO Y AJUSTES DE INVENTARIO
// ============================================================================

// --- 1. MÉTODOS DE PAGO (por sucursal) ---
window._mpEditando = null;
window._mpDatos = [];
window._mpSucursales = [];
window._mpAsignaciones = {};

window.cargarMetodosPagoParametros = async function() {
    try {
        const [mp, su, asg] = await Promise.all([
            clienteSupabase.from('metodos_pago').select('*').eq('id_empresa', window.miEmpresaId).eq('activo', true).order('orden').order('nombre'),
            clienteSupabase.from('sucursales').select('id, nombre').eq('id_empresa', window.miEmpresaId).order('nombre'),
            clienteSupabase.from('metodos_pago_sucursales').select('id_metodo_pago, id_sucursal').eq('id_empresa', window.miEmpresaId)
        ]);
        if (mp.error) throw mp.error;
        const data = mp.data || [];
        window._mpDatos = data; window._mpSucursales = su.data || [];
        window._mpAsignaciones = {};
        (asg.data || []).forEach(a => (window._mpAsignaciones[a.id_metodo_pago] ||= []).push(a.id_sucursal));

        const tbody = document.getElementById('tabla-metodos-pago');
        if (!tbody) return;
        if (!data.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="px-6 py-8 text-center text-slate-400 font-bold">Aún no hay métodos de pago configurados.</td></tr>';
            return;
        }
        const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        tbody.innerHTML = data.map((mp, idx) => {
            let icono = '🪙';
            if (mp.tipo === 'EFECTIVO') icono = '💵';
            if (mp.tipo === 'TARJETA') icono = '💳';
            if (mp.tipo === 'TRANSFERENCIA') icono = '📱';
            if (mp.tipo === 'CREDITO') icono = '📝';
            const ids = window._mpAsignaciones[mp.id] || [];
            const donde = ids.length ? ids.map(i => esc((window._mpSucursales.find(s => s.id === i) || {}).nombre || '—')).join(', ') : 'Todas las sucursales';
            return `
            <tr class="hover:bg-slate-50 transition-colors">
                <td class="px-6 py-4 font-black text-slate-800">
                    <div class="flex items-center gap-3">
                        <div class="flex flex-col -my-1">
                            <button onclick="moverMetodoPago(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} title="Subir" class="text-slate-400 hover:text-slate-900 disabled:opacity-20 leading-none"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="m6 15 6-6 6 6"/></svg></button>
                            <button onclick="moverMetodoPago(${idx}, 1)" ${idx === data.length - 1 ? 'disabled' : ''} title="Bajar" class="text-slate-400 hover:text-slate-900 disabled:opacity-20 leading-none"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="m6 9 6 6 6-6"/></svg></button>
                        </div>
                        <span>${icono} ${esc(mp.nombre)}</span>
                    </div>
                </td>
                <td class="px-6 py-4"><span class="bg-slate-100 text-slate-600 px-3 py-1 rounded-md text-xs font-bold border border-slate-200">${esc(mp.tipo)}</span></td>
                <td class="px-6 py-4">
                    <span class="font-bold text-slate-600">${esc(mp.moneda)}</span>
                    ${Number(mp.tasa_cambio) !== 1 ? `<span class="block text-[10px] text-blue-500 font-bold mt-0.5">Tasa: ×${mp.tasa_cambio}</span>` : ''}
                </td>
                <td class="px-6 py-4 text-xs text-slate-600 font-bold">${donde}</td>
                <td class="px-6 py-4 text-center whitespace-nowrap">
                    <button onclick="abrirModalNuevoMetodoPago('${mp.id}')" class="text-blue-600 hover:text-blue-800 font-bold text-sm px-3 py-1 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors">Editar</button>
                    <button onclick="eliminarMetodoPago('${mp.id}')" class="text-red-400 hover:text-red-600 font-bold text-sm px-3 py-1 bg-red-50 hover:bg-red-100 rounded-md transition-colors">Ocultar</button>
                </td>
            </tr>`;
        }).join('');
    } catch (error) {
        console.error("Error cargando métodos:", error);
    }
}

// Orden en que aparecen las formas de pago (cierre de caja y POS)
window.moverMetodoPago = async function(idx, dir) {
    const lista = [...window._mpDatos];
    const j = idx + dir;
    if (j < 0 || j >= lista.length) return;
    [lista[idx], lista[j]] = [lista[j], lista[idx]];
    window._mpDatos = lista;
    const { error } = await clienteSupabase.rpc('ordenar_metodos_pago', { p_id_empresa: window.miEmpresaId, p_ids: lista.map(m => m.id) });
    if (error) alert('No se pudo cambiar el orden: ' + error.message);
    cargarMetodosPagoParametros();
}

window.toggleSucursalesMetodo = function() {
    const algunas = document.querySelector('input[name="mp-donde"][value="algunas"]').checked;
    document.getElementById('mp-lista-sucursales').classList.toggle('hidden', !algunas);
}

window.abrirModalNuevoMetodoPago = (idEditar) => {
    const mp = typeof idEditar === 'string' ? window._mpDatos.find(m => m.id === idEditar) : null;
    window._mpEditando = mp ? mp.id : null;
    document.getElementById('input-mp-nombre').value = mp ? mp.nombre : '';
    if (mp) {
        document.getElementById('select-mp-tipo').value = mp.tipo;
        const sel = document.getElementById('select-mp-moneda');
        if (![...sel.options].some(o => o.value === mp.moneda)) sel.insertAdjacentHTML('beforeend', `<option value="${mp.moneda}">${mp.moneda}</option>`);
        sel.value = mp.moneda;
        document.getElementById('input-mp-tasa').value = mp.tasa_cambio;
    } else {
        document.getElementById('input-mp-tasa').value = 1;
    }
    window.verificarMonedaExtranjera();
    if (mp) document.getElementById('input-mp-tasa').value = mp.tasa_cambio;
    const ids = mp ? (window._mpAsignaciones[mp.id] || []) : [];
    document.querySelector(`input[name="mp-donde"][value="${ids.length ? 'algunas' : 'todas'}"]`).checked = true;
    document.getElementById('mp-lista-sucursales').innerHTML = window._mpSucursales.map(s =>
        `<label class="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" class="mp-chk-sucursal" value="${s.id}" ${ids.includes(s.id) ? 'checked' : ''}> ${String(s.nombre).replace(/</g, '&lt;')}</label>`).join('');
    window.toggleSucursalesMetodo();
    document.getElementById('modal-nuevo-metodo').classList.remove('hidden');
}

window.cerrarModalNuevoMetodoPago = () => {
    document.getElementById('modal-nuevo-metodo').classList.add('hidden');
}

window.guardarNuevoMetodoPago = async function() {
    const nombre = document.getElementById('input-mp-nombre').value.trim();
    const tipo = document.getElementById('select-mp-tipo').value;
    const moneda = document.getElementById('select-mp-moneda').value;
    const tasaInput = parseFloat(document.getElementById('input-mp-tasa').value);
    const tasaCambio = tasaInput > 0 ? tasaInput : 1;
    if (!nombre) return alert("⚠️ Debes ingresar un nombre para el método de pago.");

    const algunas = document.querySelector('input[name="mp-donde"][value="algunas"]').checked;
    const sucursales = algunas ? [...document.querySelectorAll('.mp-chk-sucursal:checked')].map(c => c.value) : [];
    if (algunas && !sucursales.length) return alert("⚠️ Elige al menos una sucursal, o marca 'En todas las sucursales'.");

    const btn = document.getElementById('btn-guardar-mp');
    btn.innerText = "⏳ Guardando..."; btn.disabled = true;
    try {
        const { error } = await clienteSupabase.rpc('guardar_metodo_pago', {
            p_id_empresa: window.miEmpresaId, p_id: window._mpEditando, p_nombre: nombre, p_tipo: tipo,
            p_moneda: moneda === 'OTRA' ? 'CLP' : moneda, p_tasa: tasaCambio, p_sucursales: sucursales });
        if (error) throw error;
        cerrarModalNuevoMetodoPago();
        cargarMetodosPagoParametros();
    } catch (error) {
        console.error("Error al guardar método:", error);
        alert("❌ No se pudo guardar: " + (error.message || 'error'));
    } finally {
        btn.innerText = "Guardar Método"; btn.disabled = false;
    }
}

window.verificarMonedaExtranjera = function() {
    const moneda = document.getElementById('select-mp-moneda')?.value;
    const divTasa = document.getElementById('div-tasa-cambio');
    const extranjera = moneda && moneda !== 'CLP';
    divTasa?.classList.toggle('hidden', !extranjera);
    if (!extranjera) { const t = document.getElementById('input-mp-tasa'); if (t) t.value = 1; }
}

window.eliminarMetodoPago = async function(id) {
    if (!confirm("¿Ocultar esta forma de pago?\n\nDejará de aparecer en la caja, pero el historial de ventas y cierres que la usaron se conserva y se puede descargar.")) return;
    try {
        const { error } = await clienteSupabase.rpc('ocultar_metodo_pago', { p_id: id });
        if (error) throw error;
        cargarMetodosPagoParametros();
    } catch (error) {
        console.error("Error ocultando método:", error);
        alert("❌ " + (error.message || 'No se pudo ocultar.'));
    }
}

// --- 2. AJUSTES DE STOCK ---
window.cargarAjusteStock = async function() {
    try {
        const { data, error } = await clienteSupabase
            .from('empresas')
            .select('venta_sin_stock')
            .eq('id', window.miEmpresaId)
            .single();

        if (error) throw error;
        
        const toggle = document.getElementById('toggle-vender-sin-stock');
        if (toggle) toggle.checked = data.venta_sin_stock === true;
    } catch (error) {
        console.error("Error cargando ajuste de stock:", error);
    }
}

window.guardarParametroVentaSinStock = async function(valor) {
    try {
        const { error } = await clienteSupabase
            .from('empresas')
            .update({ venta_sin_stock: valor })
            .eq('id', window.miEmpresaId);

        if (error) throw error;
        
        // Pequeño aviso visual opcional
    } catch (error) {
        console.error("Error guardando stock:", error);
        alert("❌ Error al actualizar la configuración en la nube.");
        // Revertir el toggle visualmente si falló
        document.getElementById('toggle-vender-sin-stock').checked = !valor;
    }
}

// --- Resumen diario por correo: destinatarios ---
window.cargarDestinatariosResumen = async function() {
    const card = document.getElementById('card-resumen-correo'); if (!card) return;
    const admin = ['Dueño', 'Admin', 'Administrador Supremo', 'Soporte'].includes(window.miRol);
    card.classList.toggle('hidden', !admin); if (!admin) return;
    const { data } = await clienteSupabase.from('resumen_destinatarios').select('id, correo').eq('id_empresa', window.miEmpresaId).order('created_at');
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    document.getElementById('lista-destinatarios').innerHTML = (data || []).map(d =>
        `<li class="py-2 flex justify-between items-center"><span class="font-bold text-slate-700">${esc(d.correo)}</span><button onclick="quitarDestinatarioResumen('${d.id}')" class="text-red-500 hover:text-red-700 text-xs font-bold">Quitar</button></li>`).join('')
        || '<li class="py-2 text-slate-400">Aún no hay destinatarios: no se enviará ningún correo.</li>';
}
window.agregarDestinatarioResumen = async function() {
    const el = document.getElementById('input-destinatario');
    const { error } = await clienteSupabase.rpc('agregar_destinatario_resumen', { p_id_empresa: window.miEmpresaId, p_correo: el.value });
    if (error) return alert('❌ ' + error.message);
    el.value = ''; cargarDestinatariosResumen();
}
window.quitarDestinatarioResumen = async function(id) {
    const { error } = await clienteSupabase.rpc('quitar_destinatario_resumen', { p_id: id });
    if (error) return alert('❌ ' + error.message);
    cargarDestinatariosResumen();
}

// --- Mesa de monitoreo: quién ve cada panel ---
window.cargarVisibilidadMonitoreo = async function() {
    const card = document.getElementById('card-vis-monitoreo'); if (!card) return;
    const admin = ['Dueño', 'Admin', 'Administrador Supremo', 'Soporte'].includes(window.miRol);
    card.classList.toggle('hidden', !admin); if (!admin) return;
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const [pa, ro] = await Promise.all([
        clienteSupabase.from('lab_paneles').select('id, nombre, visible_para').eq('id_empresa', window.miEmpresaId).order('orden'),
        clienteSupabase.rpc('roles_equipo_lab', { p_id_empresa: window.miEmpresaId })
    ]);
    const roles = ro.data || [], paneles = pa.data || [];
    window._visRoles = roles;
    document.getElementById('lista-vis-monitoreo').innerHTML = paneles.map(p => {
        const modo = p.visible_para === null ? 'todos' : (p.visible_para.length ? 'roles' : 'admin');
        return `<div class="border rounded-xl p-4 space-y-2" data-panel="${p.id}"><p class="font-bold text-slate-800">${esc(p.nombre)}</p>
            <select onchange="visMonitoreoModo('${p.id}', this.value)" class="px-3 py-2 border rounded-lg bg-white text-sm" id="vis-modo-${p.id}">
                <option value="todos" ${modo === 'todos' ? 'selected' : ''}>Todo el equipo con acceso a Ventas</option>
                <option value="admin" ${modo === 'admin' ? 'selected' : ''}>Solo dueño y administradores</option>
                <option value="roles" ${modo === 'roles' ? 'selected' : ''}>Solo estos roles…</option></select>
            <div id="vis-roles-${p.id}" class="${modo === 'roles' ? '' : 'hidden'} flex flex-wrap gap-3">${roles.length ? roles.map(r => `<label class="flex items-center gap-1"><input type="checkbox" value="${esc(r)}" ${(p.visible_para || []).includes(r) ? 'checked' : ''}> ${esc(r)}</label>`).join('') : '<span class="text-xs text-slate-400">Aún no hay otros roles en tu equipo.</span>'}</div>
            <button onclick="guardarVisMonitoreo('${p.id}')" class="px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold">Guardar</button></div>`;
    }).join('') || '<p class="text-slate-400">Aún no hay paneles. Créalos en Ventas → Mesa de monitoreo.</p>';
}
window.visMonitoreoModo = function(id, modo) { document.getElementById('vis-roles-' + id).classList.toggle('hidden', modo !== 'roles'); }
window.guardarVisMonitoreo = async function(id) {
    const modo = document.getElementById('vis-modo-' + id).value;
    const sel = [...document.querySelectorAll('#vis-roles-' + id + ' input:checked')].map(i => i.value);
    if (modo === 'roles' && !sel.length) return alert('Marca al menos un rol, o elige “Solo dueño y administradores”.');
    const { error } = await clienteSupabase.rpc('guardar_visibilidad_lab', { p_id_panel: id, p_visible: modo === 'todos' ? null : (modo === 'admin' ? [] : sel) });
    if (error) return alert('❌ ' + error.message);
    alert('✅ Guardado');
}

// ---------- Verificadores del cierre (Getnet, efectivo en sobre, etc.) ----------
window._vfDatos = []; window._vfEditando = null;
async function cargarVerificadores() {
    const ul = document.getElementById('lista-verificadores'); if (!ul) return;
    const [{ data }, { data: mps }] = await Promise.all([
        clienteSupabase.from('cierre_verificadores').select('*').eq('id_empresa', window.miEmpresaId).eq('activo', true).order('orden'),
        clienteSupabase.from('metodos_pago').select('id, nombre').eq('id_empresa', window.miEmpresaId).eq('activo', true).order('orden').order('nombre')
    ]);
    window._vfDatos = data || []; window._vfMetodos = mps || [];
    const nom = {}; (mps || []).forEach(m => nom[m.id] = m.nombre);
    ul.innerHTML = window._vfDatos.length ? window._vfDatos.map(v => `
        <li class="px-6 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer" onclick="abrirVerificador('${v.id}')">
            <div><p class="font-bold text-slate-800">${rpEsc(v.nombre)}</p>
            <p class="text-xs text-slate-500">${v.tipo === 'efectivo' ? 'Efectivo que queda (efectivo − caja chica)' : 'Suma de: ' + (v.metodos || []).map(id => rpEsc(nom[id] || '—')).join(' + ')}</p></div>
            <span class="text-xs font-bold text-slate-400">Editar</span></li>`).join('')
        : '<li class="px-6 py-6 text-center text-slate-400">Aún no hay verificadores.</li>';
}
window.abrirVerificador = function (id) {
    const v = window._vfDatos.find(x => x.id === id) || { nombre: '', tipo: 'formas', metodos: [] };
    window._vfEditando = id || null;
    document.getElementById('vf-nombre').value = v.nombre;
    document.getElementById('vf-tipo').value = v.tipo;
    document.getElementById('vf-metodos-bloque').classList.toggle('hidden', v.tipo !== 'formas');
    document.getElementById('vf-metodos').innerHTML = (window._vfMetodos || []).map(m => `<label class="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" class="vf-chk accent-slate-900" value="${m.id}" ${(v.metodos || []).includes(m.id) ? 'checked' : ''}> ${rpEsc(m.nombre)}</label>`).join('');
    document.getElementById('vf-ocultar').classList.toggle('hidden', !id);
    document.getElementById('modal-verificador').classList.remove('hidden');
};
window.guardarVerificador = async function () {
    const tipo = document.getElementById('vf-tipo').value;
    const { error } = await clienteSupabase.rpc('guardar_verificador', {
        p_id_empresa: window.miEmpresaId, p_id: window._vfEditando, p_nombre: document.getElementById('vf-nombre').value,
        p_tipo: tipo, p_metodos: tipo === 'formas' ? [...document.querySelectorAll('.vf-chk:checked')].map(c => c.value) : [] });
    if (error) return alert(error.message);
    document.getElementById('modal-verificador').classList.add('hidden');
    cargarVerificadores();
};
window.ocultarVerificador = async function () {
    if (!window._vfEditando || !confirm('¿Quitar este verificador? Los cierres anteriores conservan su registro.')) return;
    const { error } = await clienteSupabase.rpc('ocultar_verificador', { p_id: window._vfEditando });
    if (error) return alert(error.message);
    document.getElementById('modal-verificador').classList.add('hidden');
    cargarVerificadores();
};
