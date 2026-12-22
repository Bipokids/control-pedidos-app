import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onValue, push, ref, remove, set, update } from 'firebase/database';
import { db_realtime } from '../firebase/config';

type Turno = 'Mañana' | 'Tarde';
type Visita = { text?: string };
type TablaManual = Record<string, unknown> & {
    _configuracion?: { mostrarSabado?: boolean };
};

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;
const TURNOS: Turno[] = ['Mañana', 'Tarde'];

// Las claves de lunes a viernes son las mismas que utilizaba el cronograma anterior.
const visitasDelTurno = (tabla: TablaManual, clave: string): [string, Visita][] => {
    const datos = tabla[clave];
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return [];
    return Object.entries(datos as Record<string, Visita>).filter(
        ([, visita]) => visita && typeof visita === 'object' && typeof visita.text === 'string'
    );
};

const ControlDeRemitos: React.FC = () => {
    const contenedorRef = useRef<HTMLElement>(null);
    const [espacioSuperior, setEspacioSuperior] = useState(0);
    const [tablaManual, setTablaManual] = useState<TablaManual>({});
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState('');
    const [guardandoSabado, setGuardandoSabado] = useState(false);
    const [turnoAbierto, setTurnoAbierto] = useState<string | null>(null);
    const [nombres, setNombres] = useState<Record<string, string>>({});
    const [guardando, setGuardando] = useState<Record<string, boolean>>({});
    const [edicion, setEdicion] = useState<{ clave: string; id: string; nombre: string } | null>(null);
    const [guardandoEdicion, setGuardandoEdicion] = useState(false);

    useLayoutEffect(() => {
        const medirEspacioSuperior = () => {
            const elemento = contenedorRef.current;
            if (elemento) setEspacioSuperior(Math.max(0, elemento.getBoundingClientRect().top + window.scrollY));
        };
        medirEspacioSuperior();
        window.addEventListener('resize', medirEspacioSuperior);
        return () => window.removeEventListener('resize', medirEspacioSuperior);
    }, []);

    useEffect(() => {
        const unsubscribe = onValue(ref(db_realtime, 'tablaManual'), snapshot => {
            setTablaManual(snapshot.val() || {});
            setCargando(false);
            setError('');
        }, () => {
            setCargando(false);
            setError('No se pudo cargar el cronograma. Revisá la conexión y los permisos de acceso.');
        });
        return unsubscribe;
    }, []);

    const mostrarSabado = tablaManual._configuracion?.mostrarSabado === true;
    const diasVisibles: ReadonlyArray<(typeof DIAS)[number]> = mostrarSabado ? DIAS : DIAS.slice(0, 5);
    const totalVisitas = diasVisibles.reduce<number>((total, dia) =>
        total + TURNOS.reduce((suma, turno) => suma + visitasDelTurno(tablaManual, `${dia}_${turno}`).length, 0), 0
    );
    const visitasSabado = TURNOS.reduce((total, turno) =>
        total + visitasDelTurno(tablaManual, `Sábado_${turno}`).length, 0
    );

    const cambiarSabado = async (habilitado: boolean) => {
        setGuardandoSabado(true);
        setError('');
        try {
            await set(ref(db_realtime, 'tablaManual/_configuracion/mostrarSabado'), habilitado);
        } catch {
            setError('No se pudo actualizar la opción de sábado. Revisá la conexión e intentá nuevamente.');
        } finally {
            setGuardandoSabado(false);
        }
    };

    const agregarVisita = async (clave: string) => {
        const nombre = (nombres[clave] || '').trim();
        if (!nombre || guardando[clave]) return;
        setGuardando(actual => ({ ...actual, [clave]: true }));
        setError('');
        try {
            await push(ref(db_realtime, `tablaManual/${clave}`), { text: nombre });
            setNombres(actual => ({ ...actual, [clave]: '' }));
        } catch {
            setError('No se pudo agregar el cliente. Revisá la conexión e intentá nuevamente.');
        } finally {
            setGuardando(actual => ({ ...actual, [clave]: false }));
        }
    };

    const guardarEdicion = async () => {
        if (!edicion || guardandoEdicion) return;
        const nombre = edicion.nombre.trim();
        if (!nombre) return;
        setGuardandoEdicion(true);
        setError('');
        try {
            await update(ref(db_realtime, `tablaManual/${edicion.clave}/${edicion.id}`), { text: nombre });
            setEdicion(null);
        } catch {
            setError('No se pudo editar el cliente. Revisá la conexión e intentá nuevamente.');
        } finally {
            setGuardandoEdicion(false);
        }
    };

    const eliminarVisita = async (clave: string, id: string, nombre: string) => {
        if (!window.confirm(`¿Eliminar a ${nombre} de este turno?`)) return;
        setError('');
        try {
            await remove(ref(db_realtime, `tablaManual/${clave}/${id}`));
            if (edicion?.clave === clave && edicion.id === id) setEdicion(null);
        } catch {
            setError('No se pudo eliminar el cliente. Revisá la conexión e intentá nuevamente.');
        }
    };

    return (
        <main ref={contenedorRef} style={{ minHeight: `calc(100dvh - ${espacioSuperior}px)` }} className="bg-[#070e1c] px-3 py-3 font-sans text-slate-100 sm:px-5 sm:py-4">
            <div className="mx-auto max-w-[1800px]">
                <header className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-800 pb-3">
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-400">Bipokids · Logística</p>
                        <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">Cronograma de entregas</h1>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm text-slate-400">{cargando ? '—' : totalVisitas} {totalVisitas === 1 ? 'visita' : 'visitas'}</span>
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-100">
                            <input type="checkbox" checked={mostrarSabado} disabled={cargando || guardandoSabado} onChange={event => void cambiarSabado(event.target.checked)} className="h-4 w-4 accent-cyan-400 disabled:opacity-50" />
                            Incluir sábado
                        </label>
                    </div>
                </header>

                {!mostrarSabado && visitasSabado > 0 && <p className="mb-2 shrink-0 text-xs text-slate-400">Hay {visitasSabado} {visitasSabado === 1 ? 'visita guardada' : 'visitas guardadas'} para el sábado. Activá la opción para {visitasSabado === 1 ? 'verla' : 'verlas'}.</p>}
                {error && <div role="alert" className="mb-2 shrink-0 rounded-xl border border-red-800 bg-red-950/60 p-2 text-sm text-red-200">{error}</div>}
                {cargando ? <p className="py-12 text-center text-sm text-slate-400">Cargando cronograma...</p> : (
                    <div className="overflow-x-auto">
                    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${diasVisibles.length}, minmax(150px, 1fr))`, minHeight: `max(320px, calc(100dvh - ${espacioSuperior}px - 120px))` }}>
                        {diasVisibles.map(dia => (
                            <section key={dia} aria-label={dia} className="rounded-2xl border border-slate-800 bg-[#0b1425]">
                                <div className="shrink-0 rounded-t-2xl border-b border-slate-800 bg-slate-900/90 px-3 py-3 text-center">
                                    <h2 className="text-xs font-black italic uppercase tracking-[0.25em] text-cyan-400">{dia}</h2>
                                </div>
                                {TURNOS.map(turno => {
                                    const clave = `${dia}_${turno}`;
                                    const visitas = visitasDelTurno(tablaManual, clave);
                                    const abierto = turnoAbierto === clave;
                                    return (
                                        <div key={turno} className="min-h-[140px] border-b border-slate-800/70 px-2.5 pb-2 pt-1.5 last:border-0">
                                            <div className="relative mb-1.5 flex h-6 shrink-0 items-center justify-center">
                                                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{turno}</h3>
                                                <button type="button" aria-label={`${abierto ? 'Cerrar carga de' : 'Agregar'} cliente para ${dia} ${turno}`} aria-expanded={abierto} title={abierto ? 'Cerrar' : 'Agregar cliente'} onClick={() => setTurnoAbierto(abierto ? null : clave)} className="absolute right-0 flex h-6 w-6 items-center justify-center rounded text-lg leading-none text-cyan-500 hover:bg-slate-800 hover:text-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-400">{abierto ? '×' : '+'}</button>
                                            </div>
                                            {abierto && (
                                                <form onSubmit={event => { event.preventDefault(); void agregarVisita(clave); }} className="mb-2 flex shrink-0 gap-1">
                                                    <input autoFocus aria-label={`Nombre del cliente para ${dia} ${turno}`} placeholder="Nombre del cliente" maxLength={150} value={nombres[clave] || ''} onChange={event => setNombres(actual => ({ ...actual, [clave]: event.target.value }))} className="min-w-0 flex-1 rounded border border-slate-600 bg-slate-950 px-2 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400" />
                                                    <button type="submit" disabled={guardando[clave] || !(nombres[clave] || '').trim()} aria-label={`Guardar cliente para ${dia} ${turno}`} className="rounded bg-cyan-500 px-2 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-40">OK</button>
                                                </form>
                                            )}
                                            <div>
                                                <ul className="space-y-1.5">
                                                    {visitas.map(([id, visita]) => (
                                                        <li key={id} className="group rounded-r border border-amber-500/80 border-l-4 bg-yellow-900/60 px-2 py-1.5 font-mono text-xs text-yellow-100">
                                                            {edicion?.clave === clave && edicion.id === id ? (
                                                                <form onSubmit={event => { event.preventDefault(); void guardarEdicion(); }} className="space-y-1">
                                                                    <input autoFocus aria-label={`Editar cliente de ${dia} ${turno}`} maxLength={150} value={edicion.nombre} onChange={event => setEdicion({ ...edicion, nombre: event.target.value })} className="w-full rounded border border-amber-400 bg-slate-950 px-2 py-1 text-xs text-white outline-none" />
                                                                    <div className="flex gap-2"><button type="submit" disabled={guardandoEdicion || !edicion.nombre.trim()} className="text-xs font-bold text-amber-200 disabled:opacity-50">Guardar</button><button type="button" disabled={guardandoEdicion} onClick={() => setEdicion(null)} className="text-xs text-slate-300">Cancelar</button></div>
                                                                </form>
                                                            ) : (
                                                                <div className="flex items-center justify-between gap-1">
                                                                    <span className="min-w-0 break-words font-bold uppercase">{visita.text}</span>
                                                                    <div className="flex shrink-0 items-center gap-1 text-amber-200/70"><button type="button" onClick={() => setEdicion({ clave, id, nombre: visita.text || '' })} aria-label={`Editar ${visita.text}`} title="Editar" className="rounded px-1 text-sm hover:bg-amber-400/20 hover:text-white focus:outline-none focus:ring-2 focus:ring-amber-300">✎</button><button type="button" onClick={() => void eliminarVisita(clave, id, visita.text || 'este cliente')} aria-label={`Eliminar ${visita.text}`} title="Eliminar" className="rounded px-1 text-sm hover:bg-red-700/50 hover:text-white focus:outline-none focus:ring-2 focus:ring-red-300">×</button></div>
                                                                </div>
                                                            )}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        </div>
                                    );
                                })}
                            </section>
                        ))}
                    </div>
                    </div>
                )}
            </div>
        </main>
    );
};

export default ControlDeRemitos;
