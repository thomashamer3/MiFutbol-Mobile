import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { DatabaseService, ResultadoEjecucion } from '../database.service';
import { Fila } from '../mappers';
import { PartidoRepository } from './partido.repository';

class FakeDatabase {
  consultas: { sql: string; valores: unknown[] }[] = [];
  respuestas: Fila[][] = [];
  ftsDisponible = true;
  fallarPrimeraConsulta = false;

  busquedaFtsDisponible(): boolean {
    return this.ftsDisponible;
  }

  async inicializar(): Promise<void> {
    return Promise.resolve();
  }

  async ejecutar(): Promise<ResultadoEjecucion> {
    return { cambios: 1, ultimoId: 1 };
  }

  async consultar<T>(sql: string, valores: unknown[] = []): Promise<T[]> {
    this.consultas.push({ sql, valores });
    if (this.fallarPrimeraConsulta) {
      this.fallarPrimeraConsulta = false;
      throw new Error('no such column: partido_fts');
    }
    return (this.respuestas.shift() ?? []) as T[];
  }

  async transaccion<T>(trabajo: () => Promise<T>): Promise<T> {
    return trabajo();
  }
}

function filaPartido(): Fila {
  return { id: 3, uuid: 'p-3', cancha_id: 1, camiseta_id: 2, fecha_hora: '2026-10-20' };
}

function preparar(ftsDisponible: boolean): FakeDatabase {
  const db = new FakeDatabase();
  db.ftsDisponible = ftsDisponible;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [{ provide: DatabaseService, useValue: db }] });
  return db;
}

describe('PartidoRepository.listar con búsqueda', () => {
  it('usa el índice FTS5 cuando está disponible', async () => {
    const db = preparar(true);
    db.respuestas = [[filaPartido()]];

    const repo = TestBed.inject(PartidoRepository);
    const resultado = await repo.listar({ busqueda: 'gimnasia' });

    expect(resultado).toHaveLength(1);
    expect(db.consultas).toHaveLength(1);
    expect(db.consultas[0].sql).toContain('partido_fts MATCH ?');
    expect(db.consultas[0].valores[0]).toBe('"gimnasia"');
  });

  it('cae a LIKE si FTS5 no está disponible (web o build sin FTS)', async () => {
    const db = preparar(false);
    db.respuestas = [[filaPartido()]];

    const repo = TestBed.inject(PartidoRepository);
    await repo.listar({ busqueda: 'gimnasia' });

    expect(db.consultas).toHaveLength(1);
    expect(db.consultas[0].sql).not.toContain('partido_fts MATCH');
    expect(db.consultas[0].sql).toContain('p.rival_nombre LIKE ?');
    expect(db.consultas[0].valores).toContain('%gimnasia%');
  });

  it('cae a LIKE cuando FTS5 no encuentra subcadenas', async () => {
    const db = preparar(true);
    db.respuestas = [[], [filaPartido()]];

    const repo = TestBed.inject(PartidoRepository);
    const resultado = await repo.listar({ busqueda: 'imnas' });

    expect(resultado).toHaveLength(1);
    expect(db.consultas).toHaveLength(2);
    expect(db.consultas[1].sql).toContain('p.rival_nombre LIKE ?');
  });

  it('no rompe el listado si el índice FTS5 falla en tiempo de ejecución', async () => {
    const db = preparar(true);
    db.fallarPrimeraConsulta = true;
    db.respuestas = [[filaPartido()]];

    const repo = TestBed.inject(PartidoRepository);
    const resultado = await repo.listar({ busqueda: 'gimnasia' });

    expect(resultado).toHaveLength(1);
    expect(db.consultas).toHaveLength(2);
    expect(db.consultas[1].sql).toContain('p.rival_nombre LIKE ?');
  });

  it('escapa comillas para que la consulta FTS5 siga siendo válida', async () => {
    const db = preparar(true);
    db.respuestas = [[filaPartido()]];

    const repo = TestBed.inject(PartidoRepository);
    await repo.listar({ busqueda: 'la "5" cancha' });

    expect(db.consultas[0].valores[0]).toBe('"la" """5""" "cancha"');
  });

  it('sin texto de búsqueda no consulta FTS5', async () => {
    const db = preparar(true);
    db.respuestas = [[filaPartido()]];

    const repo = TestBed.inject(PartidoRepository);
    await repo.listar({ limite: 10 });

    expect(db.consultas[0].sql).not.toContain('MATCH');
    expect(db.consultas[0].valores.at(-1)).toBe(10);
  });

  it('conserva los partidos aunque falte su cancha o camiseta', async () => {
    const db = preparar(false);
    db.respuestas = [[filaPartido()]];

    const repo = TestBed.inject(PartidoRepository);
    await repo.listar();

    expect(db.consultas[0].sql).toContain('LEFT JOIN cancha c');
    expect(db.consultas[0].sql).toContain('LEFT JOIN camiseta k');
  });

  it('pagina con un cursor (fecha_hora, id) en row values', async () => {
    const db = preparar(false);

    const repo = TestBed.inject(PartidoRepository);
    await repo.listar({ cursorFecha: '2026-10-20', cursorId: 7, limite: 50 });

    expect(db.consultas[0].sql).toContain('(p.fecha_hora, p.id) < (?, ?)');
    expect(db.consultas[0].valores).toEqual(['2026-10-20', 7, 50]);
  });

  it('filtra solo borradores', async () => {
    const db = preparar(false);

    const repo = TestBed.inject(PartidoRepository);
    await repo.listar({ incluirBorradores: true, soloBorradores: true });

    expect(db.consultas[0].sql).toContain("p.estado = 'borrador'");
    expect(db.consultas[0].sql).not.toContain("p.estado = 'finalizado'");
  });
});
