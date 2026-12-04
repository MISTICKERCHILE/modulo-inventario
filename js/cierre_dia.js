// ==========================================================
// CIERRE DEL DÍA: con POS (suma de turnos) o declarando ventas a mano.
// ==========================================================
const CD = { sucursales: [], metodos: [], estado: null, cerrado: false, otros: [] };
const cdEsc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cdFmt = (n, m) => (m || 'CLP') + ' ' + Number(n || 0).toLocaleString('es-CL', { maximumFractionDigits: ['CLP', 'COP', 'PYG', 'JPY'].includes(m) ? 0 : 2 });
const cdFecha = (d) => { const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}-${m}-${y}`; };

window.cargarCierreDia = async function () {
    // Solo las sucursales a las que la persona tiene llave (Dueño/Admin: todas)
    const [mis, em] = await Promise.all([
        clienteSupabase.rpc('mis_sucursales', { p_id_empresa: window.miEmpresaId }),
        clienteSupabase.from('empresas').select('zona_horaria').eq('id', window.miEmpresaId).maybeSingle()
    ]);
    const ids = mis.data || [];
    const su = ids.length ? await clienteSupabase.from('sucursales').select('id, nombre').in('id', ids).order('nombre') : { data: [] };
    CD.sucursales = su.data || [];
    CD.tz = (em.data && em.data.zona_horaria) || 'America/Santiago';
    CD.hoy = new Date().toLocaleDateString('en-CA', { timeZone: CD.tz });
    document.getElementById('cd-fecha').value = CD.hoy;
    document.getElementById('cd-fecha').max = CD.hoy;
    const c = window.configVentas;
    // Sin POS solo se puede declarar; con POS se elige
    const conPos = typeof window.funcionVentasActiva === 'function' ? window.funcionVentasActiva('pos') : (!c || c.canal !== 'importacion');
    document.getElementById('cd-modo').value = (conPos && (!c || c.canal !== 'importacion')) ? 'POS' : 'MANUAL';
    document.getElementById('cd-modo-bloque').classList.toggle('hidden', !conPos);
    document.getElementById('cd-responsable').value = '';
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
        .eq('id_empresa', window.miEmpresaId).eq('fecha', CD.hoy);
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
    let msg = '';
    if (CD.cerrado) msg = ['bg-slate-100 text-slate-700', 'Este día ya está cerrado para esta sucursal. Puedes verlo en “Últimos cierres”.'];
    else if (modo === 'POS' && data.turnos_abiertos > 0) msg = ['bg-amber-50 text-amber-800', `Hay ${data.turnos_abiertos} turno(s) abierto(s) en esta sucursal. Ciérralos en el POS antes de cerrar el día.`];
    if (msg) { aviso.className = 'rounded-lg p-3 text-sm font-bold ' + msg[0]; aviso.innerText = msg[1]; }
    CD.bloqueado = CD.cerrado || (modo === 'POS' && data.turnos_abiertos > 0);
    document.getElementById('cd-cuerpo').innerHTML = CD.metodos.length ? CD.metodos.map((m, i) => `
        <div class="grid grid-cols-1 md:grid-cols-4 gap-2 items-center border border-slate-200 rounded-lg p-3">
            <div class="font-bold text-slate-800">${cdEsc(m.nombre)} <span class="text-[10px] text-slate-400">${cdEsc(m.moneda)}</span></div>
            <div class="text-sm text-slate-500">${modo === 'POS' ? `Sistema: <b class="text-slate-800">${cdFmt(m.sistema, m.moneda)}</b> <span class="text-xs">(${m.n} ventas)</span>` : ''}</div>
            <input type="number" min="0" step="any" id="cd-decl-${i}" oninput="cdRecalcular()" placeholder="Monto declarado" class="px-3 py-2 border rounded-lg text-sm text-right md:col-span-2">
        </div>`).join('') : '<p class="text-sm text-slate-400">No hay formas de pago para esta sucursal. Créalas en Parámetros.</p>';
    cdRecalcular();
}

const cdOtrosDe = (idMetodo) => CD.otros.filter(o => o.id_metodo_pago === idMetodo).reduce((a, o) => a + (o.monto || 0), 0);
function cdAgregarOtro() { CD.otros.push({ id_metodo_pago: (CD.metodos[0] || {}).id_metodo_pago || null, monto: 0, motivo: '' }); cdPintarOtros(); }
function cdQuitarOtro(i) { CD.otros.splice(i, 1); cdPintarOtros(); cdRecalcular(); }
function cdPintarOtros() {
    const c = document.getElementById('cd-otros'); if (!c) return;
    c.innerHTML = CD.otros.map((o, i) => `<div class="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
        <select onchange="CD.otros[${i}].id_metodo_pago=this.value; cdRecalcular()" class="md:col-span-3 px-2 py-2 border rounded-lg bg-white text-sm">${CD.metodos.map(m => `<option value="${m.id_metodo_pago}" ${m.id_metodo_pago === o.id_metodo_pago ? 'selected' : ''}>${cdEsc(m.nombre)}</option>`).join('')}</select>
        <input type="number" step="any" value="${o.monto || ''}" placeholder="Monto (+/−)" oninput="CD.otros[${i}].monto=parseFloat(this.value)||0; cdRecalcular()" class="md:col-span-3 px-2 py-2 border rounded-lg text-sm text-right">
        <input value="${cdEsc(o.motivo)}" maxlength="200" placeholder="Motivo" oninput="CD.otros[${i}].motivo=this.value" class="md:col-span-5 px-2 py-2 border rounded-lg text-sm">
        <button onclick="cdQuitarOtro(${i})" class="md:col-span-1 text-slate-400 hover:text-red-600">✕</button></div>`).join('');
}

function cdLeer() {
    return CD.metodos.map((m, i) => ({ ...m, declarado: parseFloat(document.getElementById('cd-decl-' + i)?.value) || 0 }));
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
        const suma = filas.reduce((a, f) => a + f.declarado, 0), total = parseFloat(document.getElementById('cd-total-dia').value) || 0;
        const otros = CD.otros.reduce((a, o) => a + (o.monto || 0), 0);
        const dif = total + otros - suma; cuadra = dif === 0;
        html = `Suma por forma de pago: ${suma.toLocaleString('es-CL')} · Total del día: ${total.toLocaleString('es-CL')}${otros ? ' · otros cobros ' + otros.toLocaleString('es-CL') : ''} · diferencia <span class="${cuadra ? 'text-emerald-600' : 'text-red-600'}">${dif.toLocaleString('es-CL')}</span>`;
    }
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
    if (!confirm('¿Cerrar el día? No se puede deshacer.')) return;
    const { data, error } = await clienteSupabase.rpc('cerrar_dia', {
        p_id_sucursal: document.getElementById('cd-sucursal').value, p_fecha: document.getElementById('cd-fecha').value, p_modo: modo,
        p_responsable: resp, p_comentario: com || null,
        p_declarado: filas.map(f => ({ id_metodo_pago: f.id_metodo_pago, monto: f.declarado })),
        p_total_dia: modo === 'MANUAL' ? (parseFloat(document.getElementById('cd-total-dia').value) || 0) : null,
        p_otros: otros.map(o => ({ id_metodo_pago: o.id_metodo_pago, monto: o.monto, motivo: o.motivo.trim() })) });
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
    await cdCargarDia(); cdCargarHistorial();
}

async function cdCargarHistorial() {
    const { data } = await clienteSupabase.from('cierres_dia').select('*').eq('id_empresa', window.miEmpresaId).in('id_sucursal', CD.sucursales.map(s => s.id)).order('fecha', { ascending: false }).limit(30);
    const nom = {}; CD.sucursales.forEach(s => nom[s.id] = s.nombre);
    document.getElementById('cd-historial').innerHTML = (data || []).map(c => {
        const tot = Object.entries(c.totales || {}).map(([m, o]) => cdFmt(o.declarado, m)).join(' · ');
        return `<tr><td class="px-3 py-2 font-bold">${cdFecha(c.fecha)}</td><td class="px-3 py-2">${cdEsc(nom[c.id_sucursal] || '')}</td><td class="px-3 py-2 text-slate-500">${c.modo === 'POS' ? 'POS' : 'Declarado'}</td>
            <td class="px-3 py-2">${cdEsc(c.responsable)}</td><td class="px-3 py-2 text-right">${tot}</td>
            <td class="px-3 py-2 text-center" title="${cdEsc(c.comentario || '')}">${c.cuadrado ? '<span class="text-emerald-600 font-bold">Cuadrado</span>' : '<span class="text-red-600 font-bold">Con diferencia</span>'}</td></tr>`;
    }).join('') || '<tr><td colspan="6" class="px-3 py-6 text-center text-slate-400">Aún no hay cierres.</td></tr>';
}
