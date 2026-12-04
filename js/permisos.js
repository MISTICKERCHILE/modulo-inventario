// ==========================================================
// PERMISOS POR ROL
// Lo que ve cada persona = lo que la empresa tiene encendido (Funciones)
//                        + lo que su rol permite (este archivo)
//                        + las sucursales de su llave.
// La base valida lo sensible; aquí se ordena la pantalla.
// ==========================================================
window.PERMISOS = { catalogo: [], mios: null, alcance: null, porVista: {} };

// Botones del menú que muestran un módulo completo
const PERM_BOTONES_MODULO = {
    ventas:     ['btn-menu-dashboard_ventas', 'submenu-dashboard_ventas'],
    inventario: ['btn-menu-dashboard', 'submenu-inventario'],
    compras:    ['btn-menu-compras', 'submenu-compras'],
    personas:   ['btn-menu-dashboard_personas', 'submenu-dashboard_personas'],
    reportes:   ['btn-menu-reportes'],
    catalogos:  ['btn-menu-catalogos']
};

window.cargarPermisos = async function () {
    window.PERMISOS.mios = null;
    try {
        const [cat, mios, alc] = await Promise.all([
            window.PERMISOS.catalogo.length ? { data: window.PERMISOS.catalogo } : clienteSupabase.from('permisos_catalogo').select('*').order('orden'),
            clienteSupabase.rpc('mis_permisos', { p_id_empresa: window.miEmpresaId }),
            clienteSupabase.rpc('mi_alcance', { p_id_empresa: window.miEmpresaId })
        ]);
        window.PERMISOS.catalogo = cat.data || [];
        window.PERMISOS.porVista = {};
        window.PERMISOS.catalogo.forEach(c => { if (c.vista) window.PERMISOS.porVista[c.vista] = c.clave; });
        if (!mios.error) window.PERMISOS.mios = new Set(mios.data || []);
        window.PERMISOS.alcance = alc.data || null;
    } catch (e) { console.error('Permisos:', e); }
    window.aplicarPermisos();
    // Si quedó abierta una pantalla que el rol no permite (ej. al recargar), volvemos al inicio
    const actual = localStorage.getItem('pantalla_actual');
    const clave = window.permisoDeVista(actual);
    if (clave && !window.tienePermiso(clave) && typeof window.cambiarVista === 'function') window.cambiarVista('home');
};

// Sin permisos cargados (o Dueño) se muestra todo
window.tienePermiso = function (clave) {
    if (!clave) return true;
    if (window.miRol === 'Dueño' || window.miRol === 'Administrador Supremo' || window.miRol === 'Soporte') return true;
    const p = window.PERMISOS.mios;
    return !p || p.has(clave);
};

// Clave que protege una pantalla (para el guardia de cambiarVista)
window.permisoDeVista = (vista) => window.PERMISOS.porVista[vista] || null;

window.aplicarPermisos = function () {
    // Módulos del menú
    Object.entries(PERM_BOTONES_MODULO).forEach(([mod, ids]) => {
        const ok = window.tienePermiso(mod);
        ids.forEach(id => document.getElementById(id)?.classList.toggle('perm-oculto', !ok));
    });
    // Pantallas del menú (btn-menu-<vista>)
    window.PERMISOS.catalogo.forEach(c => {
        if (c.tipo !== 'pantalla' || !c.vista) return;
        document.getElementById('btn-menu-' + c.vista)?.classList.toggle('perm-oculto', !window.tienePermiso(c.clave));
    });
    // Parámetros (menú de usuario) y Empresas
    const par = document.getElementById('btn-menu-parametros');
    if (par) par.classList.toggle('hidden', !window.tienePermiso('admin_empresa'));
    // Cualquier elemento marcado en las vistas
    document.querySelectorAll('[data-perm]').forEach(el => el.classList.toggle('perm-oculto', !window.tienePermiso(el.dataset.perm)));
    window.ocultarGruposVacios();
};

// Un grupo del dashboard sin nada visible no se muestra
window.ocultarGruposVacios = function () {
    document.querySelectorAll('[data-cfg-grupo]').forEach(g => {
        const items = g.querySelectorAll('[data-cfg-item]');
        const alguno = Array.from(items).some(el => !el.classList.contains('cfg-oculto') && !el.classList.contains('perm-oculto'));
        g.classList.toggle('cfg-oculto', items.length > 0 && !alguno);
    });
};

// Pantalla de "sin acceso"
window.pantallaSinAcceso = function (main) {
    main.innerHTML = `
        <div class="flex flex-col items-center justify-center h-full text-center space-y-4 px-4">
            <div class="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
                <svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"/></svg>
            </div>
            <h2 class="text-2xl font-black text-slate-800">No tienes acceso a esta pantalla</h2>
            <p class="text-slate-500 max-w-md">Tu rol no incluye esta parte de Buddy. Si la necesitas, pídesela al Dueño o Administrador de tu empresa.</p>
            <button onclick="cambiarVista('home')" class="px-5 py-2.5 rounded-lg border border-slate-200 bg-white font-bold text-sm text-slate-700 hover:bg-slate-50">Volver al inicio</button>
        </div>`;
};
