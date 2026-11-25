import { TestBed } from '@angular/core/testing';
import initSqlJs from 'sql.js/dist/sql-asm.js';
import type { BaseSqlJs, SqlJsStatic } from 'sql.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { DatabaseService, ResultadoEjecucion } from '../db/database.service';
import { PartidoRepository } from '../db/repositories/partido.repository';
import { Fila } from '../db/mappers';
import {
  MARCAR_VERSION_1,
  MARCAR_VERSION_2,
  MARCAR_VERSION_3,
  MIGRACION_1,
  MIGRACION_2,
  MIGRACION_3,
  PRAGMAS,
} from '../db/schema';
import { ImportService } from './import.service';

const MOVIL = {
  formato: 'mifutbolmobile-import',
  version: 1,
  origen: 'MiFutbolC',
  perfil: { nombre: 'Hamer' },
  canchas: [
    {
      nombre: 'Predio Talleres ',
      telefono: '011 2440-8788',
      direccion: 'Barragan 4400',
      localidad: 'Remedios de Escalada',
      tipoCancha: 'Futbol 5, Futbol 7',
      superficie: 'Sintetico',
      techadaEstado: 'NO',
      tieneIluminacion: true,
      horarioAperturaMin: 480,
      horarioCierreMin: 0,
      precioHoraDiaCentavos: 650000,
      precioHoraNocheCentavos: 650000,
      tieneVestuarios: true,
      tieneDuchas: true,
      tieneBuffet: true,
      tieneEstacionamiento: true,
      cantidadCanchas: 5,
      estado: 'Excelente',
      descripcion: 'La de Siempre',
      activa: true,
      tieneGrabacion: false,
      latitud: -34.724652,
      longitud: -58.3938,
    },
  ],
  camisetas: [
    {
      nombre: 'Independiente',
      colorPrincipal: '',
      marca: 'Puma',
      modelo: 'Titular',
      costoCentavos: 5000000,
      activa: true,
    },
  ],
  equipos: [{ nombre: 'Xd2', tipo: 1, tipoFutbol: 7, activa: true }],
  botines: [{ nombre: 'Goletto VIII TF', activa: true }],
  partidos: [
    {
      fechaHora: '2026-10-18T20:00:00',
      goles: 0,
      asistencias: 1,
      resultado: 1,
      rendimientoGeneral: 8,
      cansancio: 6,
      estadoAnimo: 9,
      comentarioPersonal: 'Los Amigos de Facu me Dijieron que ataje',
      clima: 1,
      dia: 5,
      precioCentavos: 600000,
      tipoPartido: 1,
      condicionCancha: 'Excelente',
      estadoCancha: 1,
      golesEquipo: -1,
      golesRival: -1,
      formatoPartido: 'Futbol 5',
      tarjeta: 1,
      atajasteTodoElPartido: true,
      diferenciaGol: 6,
      cancha: 'Predio Talleres ',
      camiseta: 'Independiente',
      botin: 'Goletto VIII TF',
      equipo: 'Xd2',
      estado: 'finalizado',
    },
  ],
  lesiones: [
    {
      tipo: 'Inflamacion Rodilla Derecha',
      descripcion: 'Inflamacion',
      fecha: '01/02/2026 21:40',
      camiseta: 'Independiente',
      estado: 'RECUPERADO',
    },
  ],
  financiamiento: [
    {
      fecha: '2026-01-09',
      tipo: 1,
      categoria: 5,
      descripcion: 'Atomo Desinflamante',
      montoCentavos: 1190000,
      itemEspecifico: 'Crema',
    },
  ],
  recordatorios: [
    {
      titulo: 'Comprar crema',
      descripcion: 'Para la rodilla',
      fechaHora: '2026-02-02T09:00:00',
      tematica: 'Salud',
    },
  ],
};

const PARTIDOS_C = [
  {
    cancha: 'Las Heras Sports',
    fecha: '2026-10-12 19:00',
    goles: 0,
    asistencias: 0,
    camiseta: 'Flamengo',
    resultado: 'VICTORIA',
    clima: 'Despejado',
    dia: 'Atardecer',
    rendimiento_general: 8,
    cansancio: 6,
    estado_animo: 8,
    comentario_personal: 'Ataje poco al principio',
    atajaste_todo_el_partido: 1,
  },
  {
    cancha: 'Predio Talleres',
    fecha: '2026-09-20 19:00',
    goles: 0,
    asistencias: 0,
    camiseta: 'Bastard Munchen Hamer 33',
    resultado: 'DERROTA',
    clima: 'Cancha inundada',
    dia: 'Atardecer',
    rendimiento_general: 7,
    cansancio: 6,
    estado_animo: 7,
    comentario_personal: 'Cancha muy mojada',
    atajaste_todo_el_partido: 2,
  },
];

let SQL: SqlJsStatic;

class SqlJsDatabase {
  constructor(readonly db: BaseSqlJs) {}

  busquedaFtsDisponible(): boolean {
    return false;
  }

  async inicializar(): Promise<void> {
    return Promise.resolve();
  }

  async ejecutar(sql: string, valores: unknown[] = []): Promise<ResultadoEjecucion> {
    this.db.run(sql, valores as never[]);
    const cambios = this.db.exec('SELECT changes();')[0]?.values[0]?.[0];
    const ultimo = this.db.exec('SELECT last_insert_rowid();')[0]?.values[0]?.[0];
    return {
      cambios: typeof cambios === 'number' ? cambios : 0,
      ultimoId: typeof ultimo === 'number' ? ultimo : null,
    };
  }

  async consultar<T>(sql: string, valores: unknown[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(valores as never[]);
      const filas: T[] = [];
      while (stmt.step()) {
        filas.push(stmt.getAsObject() as T);
      }
      return filas;
    } finally {
      stmt.free();
    }
  }

  private activa = false;

  transaccionAislada<T>(trabajo: (con: <S>(s: S) => S) => Promise<T>): Promise<T> {
    return this.transaccion(() => trabajo((s) => s));
  }

  /** Como DatabaseService: BEGIN/COMMIT reales y las anidadas se suman. */
  async transaccion<T>(trabajo: () => Promise<T>): Promise<T> {
    if (this.activa) {
      return trabajo();
    }
    this.db.exec('BEGIN;');
    this.activa = true;
    try {
      const resultado = await trabajo();
      this.db.exec('COMMIT;');
      return resultado;
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    } finally {
      this.activa = false;
    }
  }
}

function crearBase(): SqlJsDatabase {
  const db = new SQL.Database();
  db.exec(PRAGMAS.join('\n'));
  db.exec(MIGRACION_1 + '\n' + MARCAR_VERSION_1);
  db.exec(MIGRACION_2 + '\n' + MARCAR_VERSION_2);
  db.exec(MIGRACION_3 + '\n' + MARCAR_VERSION_3);
  return new SqlJsDatabase(db);
}

describe('importación MiFutbolC -> MiFutbolMobile', () => {
  let db: SqlJsDatabase;
  let importService: ImportService;

  beforeAll(async () => {
    SQL = await initSqlJs();
  }, 60_000);

  function preparar(): void {
    db = crearBase();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: DatabaseService, useValue: db }],
    });
    importService = TestBed.inject(ImportService);
  }

  function filas(sql: string): Fila[] {
    return db.db.exec(sql)[0]
      ? db.db.exec(sql)[0].values.map((fila) =>
          Object.fromEntries(
            (db.db.exec(sql)[0].columns as string[]).map((columna, indice) => [
              columna,
              fila[indice],
            ]),
          ),
        )
      : [];
  }

  it('importa el archivo nuevo con todos los campos y es idempotente', async () => {
    preparar();

    const primero = await importService.importarJson(JSON.stringify(MOVIL));
    expect(primero.errores).toHaveLength(0);
    expect(primero.importados).toBe(8);
    expect(primero.omitidos).toBe(0);

    const partido = filas(
      `SELECT resultado, rendimiento_general, cansancio, estado_animo, clima, dia,
              atajaste_todo_el_partido, fecha_hora, comentario_personal, diferencia_gol
       FROM partido;`,
    )[0];
    expect(partido['resultado']).toBe(1);
    expect(partido['rendimiento_general']).toBe(8);
    expect(partido['cansancio']).toBe(6);
    expect(partido['estado_animo']).toBe(9);
    expect(partido['clima']).toBe(1);
    expect(partido['dia']).toBe(5);
    expect(partido['atajaste_todo_el_partido']).toBe(1);
    // Hora de pared local sin zona (contrato de sync v2): no se corre a UTC.
    expect(partido['fecha_hora']).toBe('2026-10-18T20:00');
    expect(partido['comentario_personal']).toBe(MOVIL.partidos[0].comentarioPersonal);
    expect(partido['diferencia_gol']).toBe(6);

    const cancha = filas('SELECT nombre, telefono, tipo_cancha, latitud FROM cancha;')[0];
    expect(cancha['nombre']).toBe('Predio Talleres');
    expect(cancha['telefono']).toBe('011 2440-8788');
    expect(cancha['tipo_cancha']).toBe('Futbol 5, Futbol 7');
    expect(cancha['latitud']).toBe(-34.724652);

    const lesion = filas('SELECT fecha, camiseta_id FROM lesion;')[0];
    expect(lesion['fecha']).toBe('2026-02-01');
    expect(lesion['camiseta_id']).not.toBeNull();

    const finanzas = filas('SELECT descripcion, monto_centavos FROM financiamiento;');
    expect(finanzas).toHaveLength(1);
    expect(finanzas[0]['descripcion']).toBe('Atomo Desinflamante');
    expect(finanzas[0]['monto_centavos']).toBe(1190000);

    const recordatorio = filas('SELECT titulo, tematica FROM recordatorio;')[0];
    expect(recordatorio['titulo']).toBe('Comprar crema');
    expect(recordatorio['tematica']).toBe('Salud');

    const segundo = await importService.importarJson(JSON.stringify(MOVIL));
    expect(segundo.importados).toBe(1);
    expect(segundo.errores).toHaveLength(0);
  });

  it('acepta un array pelado de partidos de MiFutbolC', async () => {
    preparar();

    const resultado = await importService.importarJson(JSON.stringify(PARTIDOS_C));
    expect(resultado.errores).toHaveLength(0);
    expect(resultado.importados).toBe(6);

    const partidos = filas(
      'SELECT resultado, clima, dia, rendimiento_general, cansancio, estado_animo, atajaste_todo_el_partido FROM partido ORDER BY id;',
    );
    expect(partidos).toHaveLength(2);
    expect(partidos[0]['resultado']).toBe(1);
    expect(partidos[0]['clima']).toBe(1);
    expect(partidos[0]['dia']).toBe(5);
    expect(partidos[0]['rendimiento_general']).toBe(8);
    expect(partidos[1]['resultado']).toBe(3);
    expect(partidos[1]['clima']).toBe(3);
    expect(partidos[1]['atajaste_todo_el_partido']).toBe(0);

    expect(filas('SELECT nombre FROM cancha ORDER BY nombre;').map((fila) => fila['nombre'])).toEqual([
      'Las Heras Sports',
      'Predio Talleres',
    ]);
  });

  it('deshace sólo el registro que falla a mitad y sigue con el resto', async () => {
    preparar();
    const partidos = TestBed.inject(PartidoRepository);
    const original = partidos.crear.bind(partidos);
    vi.spyOn(partidos, 'crear').mockImplementationOnce(async (...args) => {
      // Escribe algo y después falla: el SAVEPOINT tiene que deshacerlo.
      await original(...args);
      throw new Error('falla a mitad');
    });

    const resultado = await importService.importarJson(JSON.stringify(PARTIDOS_C));

    expect(resultado.errores).toHaveLength(1);
    expect(resultado.importados).toBe(5);
    expect(filas('SELECT COUNT(*) AS total FROM partido;')[0]['total']).toBe(1);
    expect(filas('SELECT COUNT(*) AS total FROM cancha;')[0]['total']).toBe(2);
    // La transacción global quedó cerrada (COMMIT hecho).
    expect(() => db.db.exec('BEGIN; COMMIT;')).not.toThrow();
  });
});




