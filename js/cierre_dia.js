// ==========================================================
// CIERRE DEL DÍA: con POS (suma de turnos) o declarando ventas a mano.
// ==========================================================
const CD = { sucursales: [], metodos: [], estado: null, cerrado: false, otros: [] };
const cdEsc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cdFmt = (n, m) => { const v = Number(n || 0).toLocaleString('es-CL', { maximumFractionDigits: ['CLP', 'COP', 'PYG', 'JPY'].includes(m || 'CLP') ? 0 : 2 });
    return (!m || m === 'CLP') ? (v.startsWith('-') ? '-$' + v.slice(1) : '$' + v) : m + ' ' + v; };
// Montos: se escriben con separador de miles (formato chileno) y se leen como número
const cdNum = (txt) => { const t = String(txt ?? '').replace(/[^\d,\-]/g, '').replace(',', '.'); const n = parseFloat(t); return isNaN(n) ? 0 : n; };
function cdFormatearInput(el, decimales) {
    const neg = el.value.trim().startsWith('-');
    let [ent, dec] = el.value.replace(/[^\d,]/g, '').split(',');
    ent = (ent || '').replace(/^0+(?=\d)/, '');
    let out = ent ? Number(ent).toLocaleString('es-CL') : '';
    if (decimales && dec !== undefined) out += ',' + dec.slice(0, 2);
    el.value = (neg ? '-' : '') + out;
}
window.cdFormatearInput = cdFormatearInput;
const cdMontoInput = (id, moneda, extra, valor) => `<div class="relative ${extra || ''}">
    <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-xs font-bold text-slate-400 pointer-events-none">${moneda === 'CLP' || !moneda ? '$' : cdEsc(moneda)}</span>
    <input type="text" inputmode="${moneda === 'CLP' || !moneda ? 'numeric' : 'decimal'}" id="${id}" value="${valor || ''}" oninput="cdFormatearInput(this, ${moneda && moneda !== 'CLP' ? 'true' : 'false'}); cdRecalcular()"
        placeholder="0" class="w-full pl-12 pr-3 py-2 border rounded-lg text-sm text-right font-bold tabular-nums"></div>`;

const cdFecha = (d) => { const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}-${m}-${y}`; };

// Sin POS solo existe "Declaro mis ventas": el selector no se muestra
window.cdAplicarModo = function (inicial) {
    const sel = document.getElementById('cd-modo'); if (!sel) return;
    const c = window.configVentas;
    const conPos = typeof window.funcionVentasActiva === 'function' ? window.funcionVentasActiva('pos') : (!c || c.canal !== 'importacion');
    const prefiereDeclarar = c && c.canal === 'importacion';
    document.getElementById('cd-modo-bloque').classList.toggle('hidden', !conPos);
    const antes = sel.value;
    if (!conPos) sel.value = 'MANUAL';
    else if (inicial) sel.value = prefiereDeclarar ? 'MANUAL' : 'POS';
    return antes !== sel.value;
};

window.cargarCierreDia = async function () {
    // Solo las sucursales a las que la persona tiene llave (Dueño/Admin: todas)
    const [mis, em] = await Promise.all([
        clienteSupabase.rpc('mis_sucursales', { p_id_empresa: window.miEmpresaId }),
        clienteSupabase.from('empresas').select('zona_horaria').eq('id', window.miEmpresaId).maybeSingle()
    ]);
    const ids = mis.data || [];
    const su = ids.length ? await clienteSupabase.from('sucursales').select('id, nombre').in('id', ids).order('nombre') : { data: [] };
    CD.sucursales = su.data || [];
    const vr = await clienteSupabase.from('cierre_verificadores').select('*').eq('id_empresa', window.miEmpresaId).eq('activo', true).order('orden');
    CD.verificadores = vr.data || [];
    CD.tz = (em.data && em.data.zona_horaria) || 'America/Santiago';
    const jr = await clienteSupabase.rpc('jornada_actual', { p_id_empresa: window.miEmpresaId });
    CD.hoy = jr.data || new Date().toLocaleDateString('en-CA', { timeZone: CD.tz });   // jornada (respeta la hora de corte)
    document.getElementById('cd-fecha').value = CD.hoy;
    document.getElementById('cd-fecha').max = CD.hoy;
    window.cdAplicarModo(true);
    // Por defecto, la persona conectada (se puede cambiar si cierra otra persona)
    document.getElementById('cd-responsable').value = (window.usuarioActual && window.usuarioActual !== 'Equipo') ? window.usuarioActual : '';
    document.getElementById('cd-comentario').value = '';
    document.getElementById('cd-cambiar').classList.toggle('hidden', CD.sucursales.length < 2);
    document.getElementById('cd-sin-acceso').classList.toggle('hidden', CD.sucursales.length > 0);
    cdCargarHistorial();

    const inicial = window.cdSucursalInicial; window.cdSucursalInicial = null;
    if (CD.sucursales.length === 0) {
        document.getElementById('cd-elegir').classList.add('hidden');
        document.getElementById('cd-panel').classList.add('hidden');
    } else if (inicial && CD.sucursales.some(x => x.id === inicial)) {
        await cdElegirSucursal(inicial);   // viene desde el dashboard
    } else if (CD.sucursales.length === 1) {
        await cdElegirSucursal(CD.sucursales[0].id);   // una sola: entra directo
    } else {
        await cdMostrarSelector();
    }
};

// Paso 1: tarjetas con las sucursales de la persona y el estado del cierre de hoy
window.cdMostrarSelector = async function () {
    document.getElementById('cd-panel').classList.add('hidden');
    document.getElementById('cd-elegir').classList.remove('hidden');
    const cont = document.getElementById('cd-tarjetas');
    const { data: hoy } = await clienteSupabase.from('cierres_dia').select('id_sucursal')
        .eq('id_empresa', window.miEmpresaId).eq('fecha', CD.hoy).eq('vigente', true);
    const cerradas = new Set((hoy || []).map(c => c.id_sucursal));
    cont.innerHTML = CD.sucursales.map(s => {
        const cerrada = cerradas.has(s.id);
        return `
        <button type="button" onclick="cdElegirSucursal('${cdEsc(s.id)}')" class="text-left bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-emerald-400 hover:bg-emerald-50/40 transition-colors group">
            <div class="flex items-start justify-between gap-2">
                <p class="font-black text-slate-800 truncate">${cdEsc(s.nombre)}</p>
                <span class="text-emerald-600 font-bold opacity-0 group-hover:opacity-100 transition-opacity">→</span>
            </div>
            <span class="inline-block mt-2 text-[11px] font-bold px-2 py-0.5 rounded ${cerrada ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-700'}">${cerrada ? 'Hoy ya está cerrada' : 'Pendiente de cierre hoy'}</span>
        </button>`;
    }).join('');
};

// Paso 2: el cierre de la sucursal elegida
window.cdElegirSucursal = async function (id) {
    const s = CD.sucursales.find(x => x.id === id);
    if (!s) return;
    document.getElementById('cd-sucursal').value = s.id;
    document.getElementById('cd-sucursal-nombre').innerText = s.nombre;
    document.getElementById('cd-elegir').classList.add('hidden');
    document.getElementById('cd-panel').classList.remove('hidden');
    await cdCargarDia();
};

async function cdCargarDia() {
    window.cdAplicarModo(false);
    const suc = document.getElementById('cd-sucursal').value, fecha = document.getElementById('cd-fecha').value;
    const modo = document.getElementById('cd-modo').value;
    const aviso = document.getElementById('cd-aviso'); aviso.classList.add('hidden');
    document.getElementById('cd-manual-total').classList.toggle('hidden', modo !== 'MANUAL');
    CD.cerrado = false; CD.otros = []; cdPintarOtros();
    if (!suc || !fecha) return;
    const { data, error } = await clienteSupabase.rpc('resumen_dia_pos', { p_id_sucursal: suc, p_fecha: fecha });
    if (error) { document.getElementById('cd-cuerpo').innerHTML = `<p class="text-sm text-red-600 font-bold">${cdEsc(error.message)}</p>`; return; }
    CD.metodos = data.metodos || [];
    CD.cerrado = !!data.cerrado;
    // Estado de la jornada: cerrada, corrección, plazo y habilitaciones
    const { data: est } = await clienteSupabase.rpc('estado_cierre_dia', { p_id_sucursal: suc, p_fecha: fecha });
    CD.estado = est || {};
    // Un día cerrado se muestra como resumen; se corrige solo si la persona lo pide (y puede)
    CD.puedeCorregir = CD.cerrado && (CD.estado.puede_corregir || !!CD.estado.habilitacion);
    if (CD.clave && CD.clave !== suc + fecha) cdLimpiarCampos();   // otro día u otra sucursal: formulario limpio
    if (!CD.cerrado || CD.clave !== suc + fecha) CD.enCorreccion = false;
    CD.clave = suc + fecha;
    CD.corrigiendo = CD.puedeCorregir && CD.enCorreccion;
    const hab = CD.estado.habilitacion;
    let msg = '';
    if (CD.estado.futuro) msg = ['bg-slate-100 text-slate-700', 'Esta jornada aún no empieza.'];
    else if (CD.cerrado && !CD.corrigiendo) msg = CD.puedeCorregir ? '' : ['bg-slate-100 text-slate-700', 'Si hay un error en este cierre, pide a un Administrador que te habilite para corregirlo.'];
    else if (CD.corrigiendo) msg = ['bg-amber-50 text-amber-800', `Estás corrigiendo el cierre (versión ${CD.estado.cierre?.version || 1}). Al guardar se crea una versión nueva y la anterior queda en el historial.${hab ? ' Te habilitaron: ' + hab.motivo + '.' : ''}`];
    else if (CD.estado.vencido) msg = ['bg-red-50 text-red-700', 'El plazo para cerrar este día venció. Pide a un Administrador que te habilite.'];
    else if (modo === 'POS' && data.turnos_abiertos > 0) msg = ['bg-amber-50 text-amber-800', `Hay ${data.turnos_abiertos} turno(s) abierto(s) en esta sucursal. Ciérralos en el POS antes de cerrar el día.`];
    else if (hab) msg = ['bg-emerald-50 text-emerald-800', 'Te habilitaron para cerrar este día: ' + hab.motivo + '.'];
    if (msg) { aviso.className = 'rounded-lg p-3 text-sm font-bold ' + msg[0]; aviso.innerText = msg[1]; }
    const lim = CD.estado.limite && !CD.cerrado && !CD.estado.vencido
        ? 'Puedes cerrar este día hasta el ' + new Date(CD.estado.limite).toLocaleString('es-CL', { timeZone: CD.tz, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '.' : '';
    document.getElementById('cd-plazo').innerText = lim;
    document.getElementById('cd-motivo-bloque').classList.toggle('hidden', !(CD.corrigiendo && !hab));
    document.getElementById('cd-btn').innerText = CD.corrigiendo ? 'Guardar corrección' : 'Cerrar día';
    document.getElementById('cd-btn-habilitar').classList.toggle('hidden', !CD.estado.puede_corregir || CD.estado.futuro);
    // Día cerrado sin corregir: resumen en vez de formulario
    const verResumen = CD.cerrado && !CD.corrigiendo;
    document.getElementById('cd-form').classList.toggle('hidden', verResumen);
    document.getElementById('cd-btn').classList.toggle('hidden', verResumen);
    document.getElementById('cd-btn-corregir').classList.toggle('hidden', !(verResumen && CD.puedeCorregir));
    document.getElementById('cd-btn-cancelar-corr').classList.toggle('hidden', !CD.corrigiendo);
    cdPintarCerrado(verResumen ? CD.estado.cierre : null);
    CD.bloqueado = CD.estado.futuro || (CD.cerrado && !CD.corrigiendo) || (!CD.cerrado && CD.estado.vencido)
        || (modo === 'POS' && data.turnos_abiertos > 0);
    // Convenios (crédito interno) van en un bloque aparte: suman al total del día, no al efectivo
    const filaMetodo = (m, i) => `
        <div class="grid grid-cols-1 md:grid-cols-4 gap-2 items-center border border-slate-200 rounded-lg p-3">
            <div class="font-bold text-slate-800">${cdEsc(m.nombre)} <span class="text-[10px] text-slate-400">${cdEsc(m.moneda)}</span></div>
            <div class="text-sm text-slate-500">${modo === 'POS' ? `Sistema: <b class="text-slate-800">${cdFmt(m.sistema, m.moneda)}</b> <span class="text-xs">(${m.n} ventas)</span>` : ''}</div>
            ${cdMontoInput('cd-decl-' + i, m.moneda, 'md:col-span-2')}
        </div>`;
    const esConvenio = (m) => String(m.tipo || '').toUpperCase() === 'CREDITO';
    const normales = CD.metodos.map((m, i) => [m, i]).filter(([m]) => !esConvenio(m));
    const convenios = CD.metodos.map((m, i) => [m, i]).filter(([m]) => esConvenio(m));
    document.getElementById('cd-cuerpo').innerHTML = CD.metodos.length
        ? normales.map(([m, i]) => filaMetodo(m, i)).join('')
          + (convenios.length ? `<div class="pt-2"><p class="text-sm font-bold text-slate-700">Ventas por cobrar (convenios)</p>
               <p class="text-xs text-slate-500 mb-2">Ventas del día que se cobran después. Suman al total del día, pero no al efectivo.</p>
               <div class="space-y-3">${convenios.map(([m, i]) => filaMetodo(m, i)).join('')}</div></div>` : '')
        : '<p class="text-sm text-slate-400">No hay formas de pago para esta sucursal. Créalas en Parámetros.</p>';
    document.getElementById('cd-verif-bloque').classList.toggle('hidden', !(CD.verificadores || []).length);
    document.getElementById('cd-verif').innerHTML = (CD.verificadores || []).map(v => `
        <div class="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
            <div class="font-bold text-sm text-slate-800">${cdEsc(v.nombre)}</div>
            ${cdMontoInput('cd-vf-' + v.id, 'CLP', '')}
            <div id="cd-vf-res-${v.id}" class="md:col-span-2 text-xs text-slate-500"></div>
        </div>`).join('');
    if (CD.corrigiendo) cdPrecargar(CD.estado.cierre);
    cdRecalcular();
}

// Resumen del cierre guardado
function cdPintarCerrado(c) {
    const box = document.getElementById('cd-cerrado');
    box.classList.toggle('hidden', !c);
    if (!c) return;
    const filas = (c.desglose || []).filter(d => Number(d.declarado) || Number(d.sistema) || Number(d.otros));
    const hora = new Date(c.created_at).toLocaleString('es-CL', { timeZone: CD.tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    box.innerHTML = `
        <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
                <p class="font-black text-slate-800">Día cerrado${c.version > 1 ? ` · versión ${c.version}` : ''}</p>
                <p class="text-xs text-slate-500">Por ${cdEsc(c.responsable)} · ${hora}${c.motivo_correccion ? ' · Motivo de la corrección: ' + cdEsc(c.motivo_correccion) : ''}</p>
            </div>
            <span class="px-2 py-1 rounded-full text-xs font-bold ${c.cuadrado ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">${c.cuadrado ? 'Cuadrado' : 'Con diferencia'}</span>
        </div>
        <div class="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
            ${filas.map(d => `<div class="flex justify-between px-3 py-2"><span class="text-slate-600">${cdEsc(d.nombre)}</span><span class="font-bold tabular-nums">${cdFmt(d.declarado, d.moneda)}</span></div>`).join('') || '<p class="px-3 py-2 text-slate-400">Sin montos declarados.</p>'}
            ${c.total_dia_declarado != null ? `<div class="flex justify-between px-3 py-2 bg-slate-50"><span class="font-bold text-slate-700">Total del día</span><span class="font-black tabular-nums">${cdFmt(c.total_dia_declarado)}</span></div>` : ''}
        </div>
        ${Number(c.caja_chica) ? (() => {
            const efe = (c.desglose || []).filter(d => String(d.tipo || '').toUpperCase() === 'EFECTIVO' && (!d.moneda || d.moneda === 'CLP')).reduce((a, d) => a + Number(d.declarado || 0) + Number(d.otros || 0), 0);
            return `<div class="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
                <div class="flex justify-between px-3 py-2"><span class="text-slate-600">Efectivo del día</span><span class="font-bold tabular-nums">${cdFmt(efe)}</span></div>
                <div class="flex justify-between px-3 py-2"><span class="text-slate-600">Caja chica <span class="text-xs text-slate-400">${cdEsc(c.caja_chica_detalle || '')}</span></span><span class="font-bold tabular-nums text-orange-600">${cdFmt(-c.caja_chica)}</span></div>
                <div class="flex justify-between px-3 py-2 bg-slate-50"><span class="font-bold text-slate-700">Efectivo que queda</span><span class="font-black tabular-nums">${cdFmt(efe - c.caja_chica)}</span></div></div>`; })() : ''}
        ${cdHtmlVerificaciones(c)}
        ${c.comentario ? `<p class="text-xs text-slate-500">Comentario: ${cdEsc(c.comentario)}</p>` : ''}`;
}

function cdHtmlVerificaciones(c) {
    const v = c.verificaciones || [];
    if (!v.length) return '';
    return `<div class="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
        <p class="px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Verificadores</p>
        ${v.map(x => `<div class="flex justify-between gap-2 px-3 py-2"><span class="text-slate-600">${cdEsc(x.nombre)}</span>
            <span class="tabular-nums">${cdFmt(x.contado)} <span class="text-xs ${Number(x.diferencia) ? 'text-red-600 font-bold' : 'text-emerald-600'}">${Number(x.diferencia) ? 'dif. ' + cdFmt(x.diferencia) : 'coincide'}</span></span></div>`).join('')}</div>`;
}

// Corrección: el formulario parte con los montos del cierre guardado
function cdPrecargar(c) {
    if (!c) return;
    const fmt = (n) => Number(n || 0).toLocaleString('es-CL');
    CD.metodos.forEach((m, i) => {
        const d = (c.desglose || []).find(x => x.id_metodo_pago === m.id_metodo_pago);
        const el = document.getElementById('cd-decl-' + i);
        if (el && d && Number(d.declarado)) el.value = fmt(d.declarado);
    });
    if (c.total_dia_declarado != null) document.getElementById('cd-total-dia').value = fmt(c.total_dia_declarado);
    CD.otros = (c.otros_cobros || []).map(o => ({ id_metodo_pago: o.id_metodo_pago, monto: Number(o.monto), motivo: o.motivo || '' }));
    cdPintarOtros();
    document.getElementById('cd-comentario').value = c.comentario || '';
    document.getElementById('cd-caja-chica').value = Number(c.caja_chica) ? fmt(c.caja_chica) : '';
    document.getElementById('cd-caja-chica-detalle').value = c.caja_chica_detalle || '';
    (c.verificaciones || []).forEach(v => { const el = document.getElementById('cd-vf-' + v.id_verificador); if (el && v.contado != null) el.value = fmt(v.contado); });
}

function cdLimpiarCampos() {
    document.querySelectorAll('[id^="cd-vf-"]').forEach(el => { if (el.tagName === 'INPUT') el.value = ''; });
    ['cd-total-dia', 'cd-comentario', 'cd-motivo', 'cd-caja-chica', 'cd-caja-chica-detalle'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    CD.otros = []; cdPintarOtros();
}

window.cdEmpezarCorreccion = function () { CD.enCorreccion = true; cdCargarDia(); };
window.cdCancelarCorreccion = function () { CD.enCorreccion = false; document.getElementById('cd-motivo').value = ''; cdCargarDia(); };

const cdOtrosDe = (idMetodo) => CD.otros.filter(o => o.id_metodo_pago === idMetodo).reduce((a, o) => a + (o.monto || 0), 0);
function cdAgregarOtro() { CD.otros.push({ id_metodo_pago: (CD.metodos[0] || {}).id_metodo_pago || null, monto: 0, motivo: '' }); cdPintarOtros(); }
function cdQuitarOtro(i) { CD.otros.splice(i, 1); cdPintarOtros(); cdRecalcular(); }
function cdPintarOtros() {
    const c = document.getElementById('cd-otros'); if (!c) return;
    c.innerHTML = CD.otros.map((o, i) => `<div class="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
        <select onchange="CD.otros[${i}].id_metodo_pago=this.value; cdRecalcular()" class="md:col-span-3 px-2 py-2 border rounded-lg bg-white text-sm">${CD.metodos.map(m => `<option value="${m.id_metodo_pago}" ${m.id_metodo_pago === o.id_metodo_pago ? 'selected' : ''}>${cdEsc(m.nombre)}</option>`).join('')}</select>
        <div class="md:col-span-3 relative"><span class="absolute inset-y-0 left-0 pl-3 flex items-center text-xs font-bold text-slate-400 pointer-events-none">$</span>
            <input type="text" inputmode="numeric" value="${o.monto ? Number(o.monto).toLocaleString('es-CL') : ''}" placeholder="Monto (+/−)" oninput="cdFormatearInput(this, false); CD.otros[${i}].monto=cdNum(this.value); cdRecalcular()" class="w-full pl-8 pr-2 py-2 border rounded-lg text-sm text-right font-bold tabular-nums"></div>
        <input value="${cdEsc(o.motivo)}" maxlength="200" placeholder="Motivo" oninput="CD.otros[${i}].motivo=this.value" class="md:col-span-5 px-2 py-2 border rounded-lg text-sm">
        <button onclick="cdQuitarOtro(${i})" class="md:col-span-1 text-slate-400 hover:text-red-600">✕</button></div>`).join('');
}

function cdLeer() {
    return CD.metodos.map((m, i) => ({ ...m, declarado: cdNum(document.getElementById('cd-decl-' + i)?.value) }));
}

function cdRecalcular() {
    const modo = document.getElementById('cd-modo').value, filas = cdLeer();
    let cuadra = true, html = '';
    if (modo === 'POS') {
        const porMon = {};
        filas.forEach(f => { const o = porMon[f.moneda] ||= { s: 0, o: 0, d: 0 }; o.s += Number(f.sistema); o.o += cdOtrosDe(f.id_metodo_pago); o.d += f.declarado; });
        cuadra = filas.every(f => f.declarado === Number(f.sistema) + cdOtrosDe(f.id_metodo_pago));
        html = Object.entries(porMon).map(([m, o]) => `${m}: sistema ${cdFmt(o.s, m)}${o.o ? ' · otros cobros ' + cdFmt(o.o, m) : ''} · declarado ${cdFmt(o.d, m)} · diferencia <span class="${o.d - o.s - o.o === 0 ? 'text-emerald-600' : 'text-red-600'}">${cdFmt(o.d - o.s - o.o, m)}</span>`).join('<br>');
    } else {
        const suma = filas.reduce((a, f) => a + f.declarado, 0), total = cdNum(document.getElementById('cd-total-dia').value);
        const otros = CD.otros.reduce((a, o) => a + (o.monto || 0), 0);
        const dif = total + otros - suma; cuadra = dif === 0;
        html = `Suma por forma de pago: ${cdFmt(suma)} · Total del día: ${cdFmt(total)}${otros ? ' · otros cobros ' + cdFmt(otros) : ''} · diferencia <span class="${cuadra ? 'text-emerald-600' : 'text-red-600'}">${cdFmt(dif)}</span>`;
    }
    // Efectivo del día menos caja chica = efectivo que debe quedar
    const efectivo = filas.filter(f => String(f.tipo || '').toUpperCase() === 'EFECTIVO' && (!f.moneda || f.moneda === 'CLP'))
        .reduce((a, f) => a + f.declarado + cdOtrosDe(f.id_metodo_pago), 0);
    const caja = cdNum(document.getElementById('cd-caja-chica')?.value);
    const ef = document.getElementById('cd-efectivo');
    if (ef) ef.innerHTML = [['Efectivo del día', efectivo, 'text-slate-800'], ['Caja chica', -caja, 'text-orange-600'], ['Efectivo que queda', efectivo - caja, efectivo - caja < 0 ? 'text-red-600' : 'text-emerald-700']]
        .map(([t, v, c]) => `<div class="bg-slate-50 rounded-lg px-3 py-2"><p class="text-[10px] font-bold text-slate-500 uppercase">${t}</p><p class="font-black tabular-nums ${c}">${cdFmt(v)}</p></div>`).join('');
    CD.cajaChica = caja;
    (CD.verificadores || []).forEach(v => {
        const el = document.getElementById('cd-vf-' + v.id), res = document.getElementById('cd-vf-res-' + v.id);
        if (!el || !res) return;
        const esperado = v.tipo === 'efectivo' ? efectivo - caja
            : filas.filter(f => (v.metodos || []).includes(f.id_metodo_pago)).reduce((a, f) => a + f.declarado, 0);
        if (!el.value.trim()) { res.innerHTML = `Debería ser <b class="text-slate-700">${cdFmt(esperado)}</b>`; return; }
        const dif = cdNum(el.value) - esperado;
        res.innerHTML = `Debería ser ${cdFmt(esperado)} · ` + (dif === 0 ? '<b class="text-emerald-600">Coincide</b>' : `<b class="text-red-600">Diferencia ${cdFmt(dif)}</b>`);
    });

    const r = document.getElementById('cd-resultado');
    r.innerHTML = (cuadra ? '✅ Cuadra en 0.<br>' : '⚠️ No cuadra en 0.<br>') + html;
    r.className = 'rounded-xl border p-4 text-sm font-bold ' + (cuadra ? 'bg-emerald-50 border-emerald-200 text-slate-700' : 'bg-red-50 border-red-200 text-slate-700');
    document.getElementById('cd-obligatorio').classList.toggle('hidden', cuadra);
    document.getElementById('cd-btn').disabled = !!CD.bloqueado;
    CD.cuadra = cuadra;
}

async function cdCerrar() {
    const modo = document.getElementById('cd-modo').value, filas = cdLeer();
    const resp = document.getElementById('cd-responsable').value.trim(), com = document.getElementById('cd-comentario').value.trim();
    if (!resp) return alert('Escribe el nombre del responsable.');
    if (!CD.cuadra && !com) return alert('No cuadra: escribe un comentario que explique la diferencia.');
    const otros = CD.otros.filter(o => o.monto);
    if (otros.some(o => !o.motivo.trim())) return alert('Cada otro cobro necesita un motivo.');
    const cajaDet = (document.getElementById('cd-caja-chica-detalle')?.value || '').trim();
    if (CD.cajaChica > 0 && !cajaDet) return alert('Indica en qué se usó la caja chica.');
    const motivo = (document.getElementById('cd-motivo')?.value || '').trim();
    if (CD.corrigiendo && !CD.estado.habilitacion && !motivo) return alert('Escribe el motivo de la corrección.');
    if (!confirm(CD.corrigiendo ? '¿Guardar la corrección? El cierre anterior queda guardado en el historial.' : '¿Cerrar el día? Una vez guardado, solo un Administrador puede habilitar una corrección.')) return;
    const { data, error } = await clienteSupabase.rpc('cerrar_dia', {
        p_id_sucursal: document.getElementById('cd-sucursal').value, p_fecha: document.getElementById('cd-fecha').value, p_modo: modo,
        p_responsable: resp, p_comentario: com || null,
        p_declarado: filas.map(f => ({ id_metodo_pago: f.id_metodo_pago, monto: f.declarado })),
        p_total_dia: modo === 'MANUAL' ? cdNum(document.getElementById('cd-total-dia').value) : null,
        p_otros: otros.map(o => ({ id_metodo_pago: o.id_metodo_pago, monto: o.monto, motivo: o.motivo.trim() })),
        p_motivo: motivo || null,
        p_caja_chica: CD.cajaChica || 0, p_caja_chica_detalle: cajaDet || null,
        p_verificaciones: (CD.verificadores || []).map(v => ({ id_verificador: v.id, contado: (document.getElementById('cd-vf-' + v.id)?.value || '').trim() ? cdNum(document.getElementById('cd-vf-' + v.id).value) : null })).filter(v => v.contado !== null) });
    if (error) return alert('No se pudo cerrar: ' + error.message);
    let correo = '';
    try {
        const { data: { session } } = await clienteSupabase.auth.getSession();
        const r = await fetch('/api/resumen-cierre', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` }, body: JSON.stringify({ id: data.id }) });
        const j = await r.json().catch(() => ({}));
        if (j.ok && j.enviados) correo = `\n📧 Resumen enviado a ${j.enviados} correo(s).`;
        else if (j.ok) correo = '\n(No hay correos configurados para el resumen diario: puedes agregarlos en Parámetros.)';
        else correo = '\n⚠️ El día se cerró, pero no se pudo enviar el correo de resumen.';
    } catch (e) { correo = '\n⚠️ El día se cerró, pero no se pudo enviar el correo de resumen.'; }
    alert((data.cuadrado ? '✅ Día cerrado y cuadrado.' : '✅ Día cerrado con diferencia registrada.') + correo);
    CD.enCorreccion = false;
    cdLimpiarCampos();
    await cdCargarDia(); cdCargarHistorial();
}

// ---------- Historial: filtros, detalle y descarga ----------
const cdISO = (d) => d.toISOString().slice(0, 10);
function cdRangoHist() {
    const p = document.getElementById('cd-h-periodo')?.value || 'ultimos';
    const d1 = document.getElementById('cd-h-desde').value || CD.hoy, d2 = document.getElementById('cd-h-hasta').value || CD.hoy;
    if (p === 'ultimos') return null;
    const base = new Date(d1 + 'T12:00:00');
    if (p === 'dia') return [d1, d1];
    if (p === 'semana') { const ini = new Date(base); ini.setDate(base.getDate() - ((base.getDay() + 6) % 7)); const fin = new Date(ini); fin.setDate(ini.getDate() + 6); return [cdISO(ini), cdISO(fin)]; }
    if (p === 'mes') { const ini = new Date(base.getFullYear(), base.getMonth(), 1, 12), fin = new Date(base.getFullYear(), base.getMonth() + 1, 0, 12); return [cdISO(ini), cdISO(fin)]; }
    return d1 <= d2 ? [d1, d2] : [d2, d1];
}
window.cdHistPeriodo = function () {
    const p = document.getElementById('cd-h-periodo').value;
    document.getElementById('cd-h-desde-b').classList.toggle('hidden', p === 'ultimos');
    document.getElementById('cd-h-hasta-b').classList.toggle('hidden', p !== 'rango');
    document.getElementById('cd-h-desde-l').innerText = p === 'rango' ? 'Desde' : p === 'dia' ? 'Día' : 'Cualquier día de ' + (p === 'semana' ? 'la semana' : 'el mes');
    if (!document.getElementById('cd-h-desde').value) document.getElementById('cd-h-desde').value = CD.hoy;
    if (!document.getElementById('cd-h-hasta').value) document.getElementById('cd-h-hasta').value = CD.hoy;
    cdCargarHistorial();
};

async function cdBuscarHistorial() {
    const sel = document.getElementById('cd-h-suc');
    if (sel && !sel.options.length) sel.innerHTML = '<option value="">Todas</option>' + CD.sucursales.map(s => `<option value="${s.id}">${cdEsc(s.nombre)}</option>`).join('');
    const suc = sel?.value;
    let q = clienteSupabase.from('cierres_dia').select('*').eq('id_empresa', window.miEmpresaId).eq('vigente', true)
        .in('id_sucursal', suc ? [suc] : CD.sucursales.map(s => s.id)).order('fecha', { ascending: false });
    const r = cdRangoHist();
    q = r ? q.gte('fecha', r[0]).lte('fecha', r[1]).limit(1000) : q.limit(30);
    const { data } = await q;
    return { data: data || [], rango: r };
}
const cdSumaFormas = (c) => (c.desglose || []).reduce((a, d) => a + Number(d.declarado || 0), 0);

async function cdCargarHistorial() {
    const { data, rango } = await cdBuscarHistorial();
    CD.hist = data; CD.histRango = rango;
    cdPintarHistorial();
}

// Orden del historial: clic en un encabezado alterna ascendente / descendente
CD.ordenHist = { col: 'fecha', dir: 'desc' };
window.cdOrdenarHist = function (col) {
    const o = CD.ordenHist;
    CD.ordenHist = { col, dir: o.col === col && o.dir === 'desc' ? 'asc' : o.col === col ? 'desc' : (['fecha', 'formas', 'total', 'dif'].includes(col) ? 'desc' : 'asc') };
    cdPintarHistorial();
};
function cdDifHist(c) {
    const td = c.total_dia_declarado != null ? Number(c.total_dia_declarado) : null;
    return td != null ? cdSumaFormas(c) - td - (c.otros_cobros || []).reduce((a, o) => a + Number(o.monto || 0), 0) : null;
}
function cdPintarHistorial() {
    const data = CD.hist || [], rango = CD.histRango;
    const nom = {}; CD.sucursales.forEach(s => nom[s.id] = s.nombre);
    const { col, dir } = CD.ordenHist;
    const val = (c) => ({ fecha: c.fecha, sucursal: nom[c.id_sucursal] || '', responsable: (c.responsable || '').toLowerCase(), formas: cdSumaFormas(c),
        total: Number(c.total_dia_declarado ?? -Infinity), dif: cdDifHist(c) ?? -Infinity, resultado: c.cuadrado ? 1 : 0 }[col]);
    data.sort((a, b) => { const x = val(a), y = val(b); const r = x < y ? -1 : x > y ? 1 : b.fecha.localeCompare(a.fecha); return dir === 'asc' ? r : -r; });
    document.querySelectorAll('[id^="cd-ord-"]').forEach(el => { el.innerText = '↕'; el.className = 'text-slate-300'; });
    const flecha = document.getElementById('cd-ord-' + col);
    if (flecha) { flecha.innerText = dir === 'asc' ? '↑' : '↓'; flecha.className = 'text-slate-900'; }
    const tot = data.reduce((a, c) => a + cdSumaFormas(c), 0), dif = data.filter(c => !c.cuadrado).length;
    document.getElementById('cd-h-resumen').innerText = data.length
        ? `${data.length} cierre(s)${rango ? ` del ${cdFecha(rango[0])} al ${cdFecha(rango[1])}` : ''} · Total ${cdFmt(tot)} · ${dif} con diferencia` : '';
    document.getElementById('cd-historial').innerHTML = data.map((c, i) => {
        const formas = cdSumaFormas(c), totalDia = c.total_dia_declarado != null ? Number(c.total_dia_declarado) : null;
        const d = totalDia != null ? formas - totalDia - (c.otros_cobros || []).reduce((a, o) => a + Number(o.monto || 0), 0) : null;
        const corr = c.version > 1 ? ` <span class="ml-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold">Corregido v${c.version}</span>` : '';
        return `<tr onclick="cdVerDetalle(${i})" class="cursor-pointer hover:bg-slate-50"><td class="px-3 py-2 font-bold whitespace-nowrap">${cdFecha(c.fecha)}${corr}</td><td class="px-3 py-2">${cdEsc(nom[c.id_sucursal] || '')}</td>
            <td class="px-3 py-2">${cdEsc(c.responsable)}</td><td class="px-3 py-2 text-right tabular-nums">${cdFmt(formas)}</td>
            <td class="px-3 py-2 text-right tabular-nums">${totalDia != null ? cdFmt(totalDia) : '—'}</td>
            <td class="px-3 py-2 text-right tabular-nums ${d ? 'text-red-600 font-bold' : 'text-slate-400'}">${d != null ? cdFmt(d) : '—'}</td>
            <td class="px-3 py-2 text-center">${c.cuadrado ? '<span class="text-emerald-600 font-bold">Cuadrado</span>' : '<span class="text-red-600 font-bold">Con diferencia</span>'}</td></tr>`;
    }).join('') || '<tr><td colspan="7" class="px-3 py-6 text-center text-slate-400">No hay cierres en este periodo.</td></tr>';
}

window.cdVerDetalle = async function (i) {
    const c = CD.hist[i]; if (!c) return;
    const nom = (CD.sucursales.find(s => s.id === c.id_sucursal) || {}).nombre || '';
    document.getElementById('cd-det-titulo').innerText = `${nom} · ${cdFecha(c.fecha)}`;
    document.getElementById('cd-det-sub').innerText = c.modo === 'POS' ? 'Cierre con POS' : 'Ventas declaradas';
    // Reutiliza el resumen del cierre
    const box = document.getElementById('cd-cerrado'); const visible = !box.classList.contains('hidden'), html = box.innerHTML;
    cdPintarCerrado(c);
    const totalDia = c.total_dia_declarado != null ? Number(c.total_dia_declarado) : null;
    const extra = totalDia != null ? `<div class="flex justify-between text-sm px-1"><span class="text-slate-600">Suma de formas de pago</span><b class="tabular-nums">${cdFmt(cdSumaFormas(c))}</b></div>
        <div class="flex justify-between text-sm px-1"><span class="text-slate-600">Diferencia</span><b class="tabular-nums ${cdSumaFormas(c) - totalDia ? 'text-red-600' : 'text-emerald-600'}">${cdFmt(cdSumaFormas(c) - totalDia)}</b></div>` : '';
    document.getElementById('cd-det-cuerpo').innerHTML = box.innerHTML.replace('Día cerrado', 'Detalle del cierre') + extra;
    box.innerHTML = html; box.classList.toggle('hidden', !visible);
    document.getElementById('cd-det-versiones').innerHTML = '';
    document.getElementById('cd-modal-det').classList.remove('hidden');
    if (c.version > 1) {
        const { data: vers } = await clienteSupabase.from('cierres_dia').select('*').eq('id_sucursal', c.id_sucursal).eq('fecha', c.fecha).order('version', { ascending: false });
        document.getElementById('cd-det-versiones').innerHTML = `<p class="text-[10px] font-bold text-slate-400 uppercase mb-1">Versiones</p>` + (vers || []).map(v => `
            <div class="text-xs border-l-2 ${v.vigente ? 'border-emerald-500' : 'border-slate-300'} pl-3 py-1 mb-1">
                <b>v${v.version}${v.vigente ? ' (vigente)' : ''}</b> · ${cdEsc(v.responsable)} · ${new Date(v.created_at).toLocaleString('es-CL', { timeZone: CD.tz })}
                · ${cdFmt(cdSumaFormas(v))} · ${v.cuadrado ? 'cuadrado' : 'con diferencia'}${v.motivo_correccion ? '<br>Motivo: ' + cdEsc(v.motivo_correccion) : ''}</div>`).join('');
    }
};

// Descarga en CSV (se abre en Excel): una fila por cierre, una columna por forma de pago
window.cdDescargarHistorial = async function () {
    const { data, rango } = await cdBuscarHistorial();
    if (!data.length) return alert('No hay cierres en este periodo.');
    const nom = {}; CD.sucursales.forEach(s => nom[s.id] = s.nombre);
    const { data: mps } = await clienteSupabase.from('metodos_pago').select('id, nombre').eq('id_empresa', window.miEmpresaId).order('orden').order('nombre');
    const formas = (mps || []).filter(m => data.some(c => (c.desglose || []).some(d => d.id_metodo_pago === m.id)));
    const verifs = [...new Set(data.flatMap(c => (c.verificaciones || []).map(v => v.nombre)))];
    const cel = (v) => { const t = String(v ?? ''); return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const enc = ['Fecha', 'Sucursal', ...formas.map(m => m.nombre), 'Total formas de pago', 'Total del día', 'Diferencia', 'Resultado',
        'Caja chica', 'Detalle caja chica', ...verifs.flatMap(n => [n, n + ' diferencia']), 'Responsable', 'Comentario', 'Versión', 'Motivo corrección'];
    const filas = [...data].sort((a, b) => a.fecha.localeCompare(b.fecha)).map(c => {
        const por = {}; (c.desglose || []).forEach(d => por[d.id_metodo_pago] = Number(d.declarado || 0));
        const suma = cdSumaFormas(c), td = c.total_dia_declarado != null ? Number(c.total_dia_declarado) : '';
        const vf = {}; (c.verificaciones || []).forEach(v => vf[v.nombre] = v);
        return [cdFecha(c.fecha), nom[c.id_sucursal] || '', ...formas.map(m => por[m.id] || 0), suma, td, td === '' ? '' : suma - td,
            c.cuadrado ? 'Cuadrado' : 'Con diferencia', Number(c.caja_chica || 0), c.caja_chica_detalle || '',
            ...verifs.flatMap(n => vf[n] ? [vf[n].contado, vf[n].diferencia] : ['', '']), c.responsable, c.comentario || '', c.version, c.motivo_correccion || ''];
    });
    const csv = '﻿' + [enc, ...filas].map(f => f.map(cel).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `Cierres ${rango ? rango[0] + ' a ' + rango[1] : 'ultimos'}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
};

// ---------- Habilitar a alguien para cerrar o corregir esta jornada ----------
window.cdAbrirHabilitar = async function () {
    const suc = document.getElementById('cd-sucursal').value, fecha = document.getElementById('cd-fecha').value;
    const { data: equipo } = await clienteSupabase.rpc('listar_equipo_empresa', { p_id_empresa: window.miEmpresaId });
    const { data: { user } } = await clienteSupabase.auth.getUser();
    const gente = (equipo || []).filter(p => p.id_usuario !== user?.id && !['Dueño', 'Soporte'].includes(p.rol)
        && (p.rol === 'Admin' || (p.sucursales || []).includes(suc)));
    document.getElementById('cd-hab-persona').innerHTML = gente.length
        ? gente.map(p => `<option value="${cdEsc(p.id_usuario)}">${cdEsc([p.nombre, p.apellido].filter(Boolean).join(' '))} · ${cdEsc(p.nombre_rol || p.rol)}</option>`).join('')
        : '<option value="">No hay personas con acceso a esta sucursal</option>';
    document.getElementById('cd-hab-dia').innerText = `${document.getElementById('cd-sucursal-nombre').innerText} · ${cdFecha(fecha)}`;
    document.getElementById('cd-hab-motivo').value = '';
    document.getElementById('cd-modal-hab').classList.remove('hidden');
};

window.cdGuardarHabilitar = async function () {
    const persona = document.getElementById('cd-hab-persona').value;
    const motivo = document.getElementById('cd-hab-motivo').value.trim();
    if (!persona) return alert('Elige a la persona.');
    if (!motivo) return alert('Escribe el motivo.');
    const { error } = await clienteSupabase.rpc('habilitar_cierre', {
        p_id_sucursal: document.getElementById('cd-sucursal').value, p_fecha: document.getElementById('cd-fecha').value,
        p_id_usuario: persona, p_motivo: motivo, p_horas: parseInt(document.getElementById('cd-hab-horas').value) || 24 });
    if (error) return alert('No se pudo habilitar: ' + error.message);
    document.getElementById('cd-modal-hab').classList.add('hidden');
    alert('Listo. La persona ya puede cerrar o corregir ese día dentro del plazo que elegiste.');
};
