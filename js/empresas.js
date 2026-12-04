window.empresasDisponibles = [];

// Evita que nombres o correos con caracteres especiales rompan (o inyecten) HTML
function escaparHTML(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

window.cargarEmpresas = async function() {
    const contenedor = document.getElementById('lista-mis-empresas') || document.querySelector('#seccion-mis-empresas div.bg-white') || document.querySelector('div:has(> p:contains("Cargando"))');
    
    if (!contenedor) return;
    
    contenedor.innerHTML = '<div class="flex justify-center py-8"><p class="text-slate-500 font-bold animate-pulse">⏳ Cargando tus entornos...</p></div>';

    try {
        const { data: { user }, error: authErr } = await clienteSupabase.auth.getUser();
        if (authErr || !user) throw new Error("No hay usuario activo.");

        // ¡AQUÍ ESTABA EL BUG! La tabla correcta es "usuarios_empresas"
        const { data, error } = await clienteSupabase.from('usuarios_empresas')
            .select('id, id_empresa, nombre_empresa, rol')
            .eq('id_usuario', user.id);

        if (error) throw error;

        if (!data || data.length === 0) {
            contenedor.innerHTML = '<p class="text-slate-500 text-center py-8">No tienes empresas asignadas aún.</p>';
            return;
        }

        // LLENAR EL SELECTOR DEL MODAL "DAR ACCESO"
        const selectModal = document.getElementById('vu-empresa');
        if(selectModal) {
            selectModal.innerHTML = data.map(e => `<option value="${e.id_empresa}|${e.nombre_empresa}">${e.nombre_empresa}</option>`).join('');
        }

        contenedor.innerHTML = data.map(e => `
            <div class="flex justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-slate-200 hover:border-emerald-400 transition-colors cursor-pointer mb-3" onclick="cargarUsuariosDeEmpresa('${e.id_empresa}', '${(e.nombre_empresa || 'Empresa').replace(/'/g, "\\'")}')">
                <div>
                    <h4 class="font-bold text-slate-800 text-lg">🏢 ${e.nombre_empresa || 'Empresa'}</h4>
                    <span class="text-xs bg-emerald-50 text-emerald-700 font-bold px-2 py-1 rounded mt-1 inline-block">Rol: ${e.rol}</span>
                </div>
                <span class="text-slate-400 hover:text-emerald-600 text-xl font-bold">→</span>
            </div>
        `).join('');
        
    } catch (err) {
        console.error("Error al cargar empresas:", err);
        contenedor.innerHTML = `<p class="text-red-500 text-center py-8 font-bold">❌ Error: ${err.message}</p>`;
    }
}

// Alias para evitar errores si el botón HTML llama a cargarMisEmpresas
window.cargarMisEmpresas = window.cargarEmpresas;

window.cargarUsuariosDeEmpresa = async function(idEmpresa, nombreEmpresa) {
    const lista = document.getElementById('lista-usuarios-empresa');
    lista.innerHTML = '<li class="p-8 text-center text-slate-400 font-bold animate-pulse">⏳ Buscando equipo e invitaciones...</li>';

    // 1. Buscamos el equipo (función segura: nombre, apellido, correo y rol de cada miembro)
    const { data: accesos, error: errAcc } = await clienteSupabase
        .rpc('listar_equipo_empresa', { p_id_empresa: idEmpresa });

    const [sucursalesEmp, rolesEmp] = await Promise.all([window.sucursalesDeEmpresa(idEmpresa), window.rolesDeEmpresa(idEmpresa)]);
    const nombreSuc = {}; sucursalesEmp.forEach(su => nombreSuc[su.id] = su.nombre);
    window._equipoActual = { idEmpresa, nombreEmpresa, accesos: accesos || [], roles: rolesEmp };

    // 2. Buscamos las invitaciones pendientes
    const { data: invitaciones, error: errInv } = await clienteSupabase.from('invitaciones')
        .select('id, email_invitado, rol, estado, enviada_en, envios')
        .eq('id_empresa', idEmpresa)
        .eq('estado', 'Pendiente');

    if(errAcc) {
        lista.innerHTML = `<li class="p-8 text-center text-red-400">Error cargando el equipo.</li>`;
        return;
    }

    let htmlFinal = `
        <li class="px-6 py-3 bg-slate-200/50 text-xs font-bold text-slate-500 uppercase tracking-wider">
            Equipo en: ${escaparHTML(nombreEmpresa)}
        </li>
    `;

    // Renderizamos a los usuarios ACTIVOS
    if (accesos && accesos.length > 0) {
        htmlFinal += accesos.map(acceso => {
            const nombreStr = escaparHTML(acceso.nombre || 'Usuario');
            const apellidoStr = escaparHTML(acceso.apellido || '');
            const nombreCompleto = `${nombreStr} ${apellidoStr}`.trim();
            const iniciales = ((acceso.nombre || 'U').substring(0,1) + (acceso.apellido ? acceso.apellido.substring(0,1) : (acceso.nombre || 'U').substring(1,2))).toUpperCase();
            const perfil = { email: escaparHTML(acceso.email || '') };

            return `
            <li class="px-6 py-4 hover:bg-white transition-colors flex justify-between items-center bg-slate-50/50">
                <div class="flex items-center gap-3">
                    <div class="w-8 h-8 rounded-full bg-slate-300 flex items-center justify-center text-slate-600 font-bold text-xs uppercase shadow-sm">
                        ${escaparHTML(iniciales)}
                    </div>
                    <div class="flex flex-col">
                        <span class="font-bold text-slate-800">${nombreCompleto}</span>
                        <span class="text-[10px] font-bold text-emerald-600 uppercase tracking-wide">${escaparHTML(acceso.nombre_rol || acceso.rol || 'Operador')} • <span class="text-slate-400 normal-case">${perfil?.email || ''}</span></span>
                        ${window.textoSucursalesMiembro(acceso, nombreSuc)}
                    </div>
                </div>
                <div class="flex flex-wrap items-center justify-end gap-2">
                    ${['Dueño', 'Soporte'].includes(acceso.rol) ? '' : `<select onchange="cambiarRolMiembro('${escaparHTML(acceso.id_usuario)}', this)" title="Rol" class="text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded px-2 py-1.5 shadow-sm">
                        ${rolesEmp.filter(r => r.nombre !== 'Dueño').map(r => `<option value="${escaparHTML(r.id)}" ${r.id === acceso.id_rol ? 'selected' : ''}>${escaparHTML(r.nombre)}</option>`).join('')}</select>`}
                    ${['Dueño', 'Admin', 'Soporte'].includes(acceso.rol) ? '' : `<button onclick="abrirSucursalesMiembro('${escaparHTML(acceso.id_usuario)}')" class="text-emerald-700 hover:text-emerald-800 font-bold text-xs bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded shadow-sm transition-transform hover:scale-105" title="Elegir a qué sucursales tiene acceso">Sucursales</button>`}
                    <button data-empresa="${escaparHTML(idEmpresa)}" data-usuario="${escaparHTML(acceso.id_usuario)}" data-nombre="${nombreCompleto}"
                            onclick="asignarPinMiembro(this.dataset.empresa, this.dataset.usuario, this.dataset.nombre)"
                            class="text-blue-500 hover:text-blue-700 font-bold text-xs bg-blue-50 px-3 py-1.5 rounded shadow-sm transition-transform hover:scale-105" title="Asignar PIN del POS">🔑 PIN</button>
                    ${acceso.rol === 'Soporte' ? '<span class="text-[10px] font-bold text-slate-400 uppercase">Acceso de soporte</span>' : `<button onclick="eliminarAcceso('${acceso.id}')" class="text-red-400 hover:text-red-600 font-bold text-xs bg-red-50 px-3 py-1.5 rounded shadow-sm transition-transform hover:scale-105" title="Revocar Acceso">Revocar</button>`}
                </div>
            </li>
            `;
        }).join('');
    } else {
        htmlFinal += `<li class="p-4 text-center text-slate-400 text-sm">No hay usuarios activos aún.</li>`;
    }

    // Renderizamos las invitaciones PENDIENTES
    if (invitaciones && invitaciones.length > 0) {
        htmlFinal += `
            <li class="px-6 py-3 bg-orange-100/50 text-xs font-bold text-orange-600 uppercase tracking-wider border-t border-orange-100">
                Invitaciones Pendientes
            </li>
        `;
        htmlFinal += invitaciones.map(inv => {
            return `
            <li class="px-6 py-4 hover:bg-white transition-colors flex justify-between items-center bg-orange-50/30">
                <div class="flex items-center gap-3">
                    <div class="w-8 h-8 rounded-full bg-orange-200 flex items-center justify-center text-orange-600 font-bold text-xl shadow-sm">
                        ⏳
                    </div>
                    <div class="flex flex-col">
                        <span class="font-bold text-slate-700">${escaparHTML(inv.email_invitado)}</span>
                        <span class="text-[10px] font-bold text-orange-500 uppercase tracking-wide">Esperando registro como ${escaparHTML(inv.rol)}</span>
                        <span class="text-[10px] text-slate-400">${inv.enviada_en ? '✉️ Correo enviado el ' + new Date(inv.enviada_en).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' }) + (inv.envios > 1 ? ' (' + inv.envios + ' envíos)' : '') : 'Correo no enviado'}</span>
                    </div>
                </div>
                <div class="flex items-center gap-2">
                    <button onclick="reenviarInvitacion('${inv.id}', this)" class="text-emerald-600 hover:text-emerald-800 font-bold text-xs bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded shadow-sm transition-transform hover:scale-105 disabled:opacity-50" title="Enviar el correo de invitación otra vez">${inv.enviada_en ? 'Reenviar' : 'Enviar correo'}</button>
                    <button onclick="cancelarInvitacion('${inv.id}')" class="text-slate-400 hover:text-slate-600 font-bold text-xs bg-white border border-slate-200 px-3 py-1.5 rounded shadow-sm transition-transform hover:scale-105" title="Cancelar Invitación">Cancelar</button>
                </div>
            </li>
            `;
        }).join('');
    }

    lista.innerHTML = htmlFinal;
}

// Envía (o reenvía) el correo de invitación. La función del servidor verifica
// en la base de datos que quien envía sea Dueño/Admin de la empresa.
window.enviarCorreoInvitacion = async function(idInvitacion) {
    try {
        const { data: { session } } = await clienteSupabase.auth.getSession();
        if (!session) return { ok: false, mensaje: 'Tu sesión expiró.' };
        const r = await fetch('/api/invitacion', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
            body: JSON.stringify({ id: idInvitacion })
        });
        const res = await r.json().catch(() => ({}));
        return { ok: r.ok && res.ok === true, mensaje: res.mensaje || 'No se pudo enviar el correo.' };
    } catch (_) {
        return { ok: false, mensaje: 'Sin conexión: no se pudo enviar el correo.' };
    }
}

window.reenviarInvitacion = async function(idInvitacion, boton) {
    if (boton) { boton.disabled = true; boton.innerText = 'Enviando...'; }
    const envio = await window.enviarCorreoInvitacion(idInvitacion);
    if (boton) { boton.disabled = false; boton.innerText = envio.ok ? '✓ Enviado' : 'Reenviar'; }
    if (!envio.ok) alert('⚠️ ' + envio.mensaje);
}

// Nueva función para cancelar una invitación que aún no ha sido aceptada
window.cancelarInvitacion = async function(idInvitacion) {
    if(confirm("¿Seguro que deseas cancelar esta invitación? El enlace dejará de funcionar.")) {
        const { error } = await clienteSupabase.rpc('cancelar_invitacion', { p_id: idInvitacion });
        if (error) return alert("❌ " + error.message);
        // Recargamos la lista (usamos un truco para re-simular el click en la empresa actual)
        window.cargarEmpresas(); 
        document.getElementById('lista-usuarios-empresa').innerHTML = '<li class="p-8 text-center text-slate-400 font-medium text-sm">👈 Selecciona una empresa a la izquierda para ver su equipo.</li>';
    }
}

// Delegador global de Formularios de Empresa (Evita recarga de página)
if(!window.eventosEmpresasAtados) {
    document.addEventListener('submit', async (e) => {
        if (e.target.id === 'form-nueva-empresa') {
            e.preventDefault();
            // Freno al doble envío: si ya se está creando, ignoramos el segundo clic/Enter
            if (window.creandoEmpresa) return;
            const val = id => (document.getElementById(id)?.value || '').trim();
            const nombreComercial = val('ne-nombre-comercial');
            const razonSocial = val('ne-razon-social');
            const rut = val('ne-rut').replace(/[\.\-\s]/g, '').toUpperCase();
            const msgError = document.getElementById('ne-error');
            const mostrarError = (m) => { msgError.innerText = m; msgError.classList.remove('hidden'); };
            msgError.classList.add('hidden');

            if (!nombreComercial || !razonSocial || !rut) return mostrarError('Completa nombre comercial, razón social y RUT.');

            const btnCrear = e.target.querySelector('button[type="submit"]');
            window.creandoEmpresa = true;
            if (btnCrear) { btnCrear.disabled = true; btnCrear.innerText = 'Creando...'; }

            // La base de datos valida el RUT, crea la empresa, su razón social principal,
            // la casa matriz amarrada a ella, los roles, y te deja como Dueño
            const { data: idNueva, error } = await clienteSupabase.rpc('crear_empresa', {
                p_nombre: razonSocial,
                p_rut: rut,
                p_pais: val('ne-pais'),
                p_nombre_comercial: nombreComercial,
                p_giro: val('ne-giro') || null,
                p_nombre_matriz: val('ne-matriz') || null
            });

            window.creandoEmpresa = false;
            if (btnCrear) { btnCrear.disabled = false; btnCrear.innerText = 'Crear Empresa'; }
            if (error) return mostrarError('No se pudo crear: ' + error.message);

            document.getElementById('modal-nueva-empresa').classList.add('hidden');
            document.getElementById('form-nueva-empresa').reset();
            window.cargarEmpresas();

            if (confirm(`✅ "${nombreComercial}" quedó creada y eres su Dueño.\n\n¿Quieres entrar ahora para seguir configurándola?`)) {
                const { data: { user } } = await clienteSupabase.auth.getUser();
                localStorage.setItem('pantalla_actual', 'home');
                window.iniciarSesionEmpresa(idNueva, nombreComercial, user?.email || '', window.usuarioActual, 'Dueño');
            }

        } else if (e.target.id === 'form-vincular-usuario') {
            e.preventDefault();
            
            const seleccion = document.getElementById('vu-empresa').value.split('|');
            const idEmpresa = seleccion[0];
            const nombreEmpresa = seleccion[1];
            const emailTarget = document.getElementById('vu-email').value.trim().toLowerCase(); // Aseguramos minúsculas
            const optRol = document.getElementById('vu-rol').selectedOptions[0];
            const rolAsignado = optRol?.dataset.admin === '1' ? 'Admin' : 'Operador';
            const idRolAsignado = optRol?.value || null;
            const sucursalesInv = rolAsignado === 'Admin' ? [] :
                Array.from(document.querySelectorAll('#vu-sucursales input:checked')).map(cb => cb.value);
            const vuError = document.getElementById('vu-error');
            vuError.classList.add('hidden');
            if (rolAsignado !== 'Admin' && sucursalesInv.length === 0) {
                vuError.innerText = 'Marca al menos una sucursal para esta persona.';
                return vuError.classList.remove('hidden');
            }

            // La base de datos valida permisos, rol permitido, miembros existentes
            // e invitaciones pendientes duplicadas antes de crearla.
            const { data: idNuevaInv, error: errInv } = await clienteSupabase.rpc('crear_invitacion', {
                p_id_empresa: idEmpresa,
                p_email: emailTarget,
                p_rol: rolAsignado,
                p_sucursales: sucursalesInv,
                p_id_rol: idRolAsignado
            });

            if (errInv) return alert("❌ No se pudo crear la invitación: " + errInv.message);
            const nuevaInv = { id: idNuevaInv };

            // 4. Armamos el Link Mágico CORTITO con el ID de la invitación
            const baseUrl = window.location.origin + window.location.pathname; 
            const urlMagica = `${baseUrl}?invite=${nuevaInv.id}`;

            // 5. Ponemos la URL en el input para que el usuario la copie
            document.getElementById('vu-link-generado').value = urlMagica;

            // 6. Ocultamos el formulario y mostramos el resultado
            document.getElementById('vu-step-1').classList.add('hidden');
            document.getElementById('vu-step-2').classList.remove('hidden');
            document.getElementById('vu-envio-icono').innerText = '✉️';
            document.getElementById('vu-envio-titulo').innerText = 'Enviando invitación...';
            document.getElementById('vu-envio-detalle').innerText = `Estamos enviando el correo a ${emailTarget}.`;

            // 7. Enviamos el correo de invitación (si falla, queda el enlace para compartir)
            const envio = await window.enviarCorreoInvitacion(nuevaInv.id);
            document.getElementById('vu-envio-icono').innerText = envio.ok ? '🎉' : '⚠️';
            document.getElementById('vu-envio-titulo').innerText = envio.ok ? '¡Invitación enviada!' : 'Invitación creada';
            document.getElementById('vu-envio-detalle').innerText = envio.ok
                ? `Le enviamos un correo a ${emailTarget} con un botón para unirse a tu equipo.`
                : `${envio.mensaje} Comparte el enlace de abajo por WhatsApp o correo.`;

            // Refrescamos la lista para que el dueño vea la invitación "Pendiente"
            window.cargarUsuariosDeEmpresa(idEmpresa, nombreEmpresa);
        }
    });
    window.eventosEmpresasAtados = true;
}

window.eliminarAcceso = async function(idRegistro) {
    if(confirm("¿Seguro que deseas revocar el acceso a este usuario para esta empresa?")) {
        const { error } = await clienteSupabase.rpc('quitar_miembro', { p_id_registro: idRegistro });
        if (error) return alert("❌ " + error.message);
        document.getElementById('lista-usuarios-empresa').innerHTML = '<li class="p-8 text-center text-slate-400 font-medium text-sm">👈 Selecciona una empresa a la izquierda para ver su equipo.</li>';
        window.cargarEmpresas();
    }
}

// --- UTILIDADES PARA EL MODAL DE INVITACIONES ---
window.cerrarModalInvitacion = function() {
    document.getElementById('modal-vincular-usuario').classList.add('hidden');
    // Reseteamos el modal a su estado original para la próxima vez
    document.getElementById('form-vincular-usuario').reset();
    document.getElementById('vu-step-1').classList.remove('hidden');
    document.getElementById('vu-step-2').classList.add('hidden');
}

window.copiarEnlaceInvitacion = function() {
    const inputLink = document.getElementById('vu-link-generado').value;
    const seleccion = document.getElementById('vu-empresa').value.split('|');
    const nombreEmpresa = seleccion[1] || 'nuestra empresa';
    const rol = document.getElementById('vu-rol').selectedOptions[0]?.text || 'parte del equipo';
    
    // Armamos el mensaje bonito
    const mensaje = `👋 ¡Hola! Te invito a unirte al equipo de *${nombreEmpresa}* en Buddy ERP como ${rol}.\n\nIngresa a este enlace seguro para crear tu cuenta y contraseña:\n${inputLink}\n\n¡Nos vemos adentro! 🚀`;
    
    // Lo copiamos al portapapeles
    navigator.clipboard.writeText(mensaje).then(() => {
        alert("✅ ¡Invitación y enlace copiados al portapapeles! Pégalo y envíalo a tu Colaborador.");
    }).catch(err => {
        alert("❌ Error copiando. Por favor, copia el enlace manualmente.");
    });
}
// ============================================================================
// LLAVE DE SUCURSALES: a qué sucursales tiene acceso cada persona
// Dueño y Admin ven todas; el resto, solo las asignadas (lo valida la base).
// ============================================================================
window.sucursalesDeEmpresa = async function(idEmpresa) {
    const { data } = await clienteSupabase.from('sucursales').select('id, nombre').eq('id_empresa', idEmpresa).order('nombre');
    return data || [];
}

window.textoSucursalesMiembro = function(acceso, nombreSuc) {
    if (['Dueño', 'Admin', 'Soporte'].includes(acceso.rol)) return '<span class="text-[11px] text-slate-400">Todas las sucursales</span>';
    const nombres = (acceso.sucursales || []).map(id => nombreSuc[id]).filter(Boolean);
    if (nombres.length === 0) return '<span class="text-[11px] font-bold text-amber-600">Sin sucursales asignadas</span>';
    return `<span class="text-[11px] text-slate-500">${nombres.map(escaparHTML).join(' · ')}</span>`;
}

function checkboxesSucursales(sucursales, marcadas) {
    if (!sucursales.length) return '<p class="text-xs text-slate-400 col-span-full">Esta empresa aún no tiene sucursales.</p>';
    return sucursales.map(su => `
        <label class="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-md cursor-pointer hover:border-emerald-400 hover:bg-emerald-50/40 transition-colors">
            <input type="checkbox" value="${escaparHTML(su.id)}" ${marcadas.includes(su.id) ? 'checked' : ''} class="w-4 h-4 accent-emerald-600">
            <span class="text-sm font-medium text-slate-700 truncate">${escaparHTML(su.nombre)}</span>
        </label>`).join('');
}

window.abrirModalInvitacion = async function() {
    document.getElementById('modal-vincular-usuario').classList.remove('hidden');
    document.getElementById('vu-error')?.classList.add('hidden');
    // Si hay una empresa abierta en "Usuarios asignados", la dejamos elegida
    const sel = document.getElementById('vu-empresa');
    if (window._equipoActual && sel) {
        const op = Array.from(sel.options).find(o => o.value.startsWith(window._equipoActual.idEmpresa + '|'));
        if (op) sel.value = op.value;
    }
    await window.pintarSucursalesInvitacion();
}

window.pintarSucursalesInvitacion = async function() {
    const idEmpresa = (document.getElementById('vu-empresa')?.value || '').split('|')[0];
    const selRol = document.getElementById('vu-rol');
    // Al cambiar de empresa, el selector de rol muestra los roles de esa empresa
    if (idEmpresa && selRol && selRol.dataset.empresa !== idEmpresa) {
        const roles = (await window.rolesDeEmpresa(idEmpresa)).filter(r => r.nombre !== 'Dueño');
        selRol.innerHTML = roles.map(r => `<option value="${escaparHTML(r.id)}" data-admin="${r.nombre === 'Admin' ? '1' : ''}" ${r.nombre === 'Colaborador' ? 'selected' : ''}>${escaparHTML(r.nombre)}${r.nombre === 'Admin' ? ' (acceso total)' : ''}</option>`).join('');
        selRol.dataset.empresa = idEmpresa;
    }
    const esAdmin = selRol?.selectedOptions[0]?.dataset.admin === '1';
    document.getElementById('vu-bloque-sucursales').classList.toggle('hidden', esAdmin);
    document.getElementById('vu-nota-admin').classList.toggle('hidden', !esAdmin);
    const cont = document.getElementById('vu-sucursales');
    if (!idEmpresa || !cont) return;
    const sucursales = await window.sucursalesDeEmpresa(idEmpresa);
    // Con una sola sucursal, la dejamos marcada
    cont.innerHTML = checkboxesSucursales(sucursales, sucursales.length === 1 ? [sucursales[0].id] : []);
}

if (!window.eventosLlaveSucursales) {
    document.addEventListener('change', (e) => {
        if (e.target.id === 'vu-empresa' || e.target.id === 'vu-rol') window.pintarSucursalesInvitacion();
    });
    window.eventosLlaveSucursales = true;
}

window.abrirSucursalesMiembro = async function(idUsuario) {
    const eq = window._equipoActual;
    const acceso = eq?.accesos.find(a => a.id_usuario === idUsuario);
    if (!acceso) return;
    window._miembroSucursales = { idEmpresa: eq.idEmpresa, idUsuario };
    document.getElementById('sm-nombre').innerText = `${[acceso.nombre, acceso.apellido].filter(Boolean).join(' ')} · ${acceso.email || ''}`;
    document.getElementById('sm-error').classList.add('hidden');
    const sucursales = await window.sucursalesDeEmpresa(eq.idEmpresa);
    document.getElementById('sm-sucursales').innerHTML = checkboxesSucursales(sucursales, acceso.sucursales || []);
    document.getElementById('modal-sucursales-miembro').classList.remove('hidden');
}

window.guardarSucursalesMiembro = async function() {
    const m = window._miembroSucursales;
    if (!m) return;
    const btn = document.getElementById('sm-guardar');
    const marcadas = Array.from(document.querySelectorAll('#sm-sucursales input:checked')).map(cb => cb.value);
    btn.disabled = true;
    const { error } = await clienteSupabase.rpc('asignar_sucursales_usuario', {
        p_id_empresa: m.idEmpresa, p_id_usuario: m.idUsuario, p_sucursales: marcadas
    });
    btn.disabled = false;
    if (error) {
        const err = document.getElementById('sm-error');
        err.innerText = 'No se pudo guardar: ' + error.message;
        return err.classList.remove('hidden');
    }
    document.getElementById('modal-sucursales-miembro').classList.add('hidden');
    window.cargarUsuariosDeEmpresa(window._equipoActual.idEmpresa, window._equipoActual.nombreEmpresa);
}

// ---------- Roles de la empresa (los crea y edita el Dueño/Admin en Parámetros) ----------
window.rolesDeEmpresa = async function(idEmpresa) {
    const { data } = await clienteSupabase.from('roles').select('id, nombre').eq('id_empresa', idEmpresa).order('created_at');
    const orden = ['Dueño', 'Admin', 'Colaborador'];
    return (data || []).sort((a, b) => (orden.indexOf(a.nombre) + 1 || 9) - (orden.indexOf(b.nombre) + 1 || 9));
}

window.cambiarRolMiembro = async function(idUsuario, sel) {
    const eq = window._equipoActual; if (!eq) return;
    const nombre = sel.selectedOptions[0]?.text || '';
    const { error } = await clienteSupabase.rpc('asignar_rol_miembro', { p_id_empresa: eq.idEmpresa, p_id_usuario: idUsuario, p_id_rol: sel.value });
    if (error) { alert('No se pudo cambiar el rol: ' + error.message); return window.cargarUsuariosDeEmpresa(eq.idEmpresa, eq.nombreEmpresa); }
    window.cargarUsuariosDeEmpresa(eq.idEmpresa, eq.nombreEmpresa);
    if (nombre !== 'Admin') {
        const acc = eq.accesos.find(a => a.id_usuario === idUsuario);
        if (acc && !(acc.sucursales || []).length) alert(`Rol cambiado a ${nombre}. Recuerda asignarle sus sucursales.`);
    }
}
