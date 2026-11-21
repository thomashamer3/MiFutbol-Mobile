import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { DatabaseService } from '../database.service';
import { Fila } from '../mappers';
import { calcularMejorRacha, StatsRepository } from './stats.repository';

class FakeDatabase {
  lecturasRacha = 0;

  async consultar<T>(sql: string): Promise<T[]> {
    if (sql.includes('COUNT(*) AS partidos')) {
      return [
        {
          partidos: 10,
          goles: 12,
          asistencias: 5,
          victorias: 6,
          empates: 2,
          derrotas: 2,
          rendimiento: 7.5,
        },
      ] as unknown as T[];
    }
    if (sql.includes('SELECT resultado')) {
      this.lecturasRacha += 1;
      return [
        { resultado: 1 },
        { resultado: 1 },
        { resultado: 2 },
        { resultado: 1 },
        { resultado: 1 },
        { resultado: 1 },
      ] as unknown as T[];
    }
    return [] as Fila[] as T[];
  }
}

describe('calcularMejorRacha', () => {
  it('cuenta la maxima cantidad de victorias consecutivas', () => {
    expect(calcularMejorRacha([1, 1, 2, 1, 1, 1, 3])).toBe(3);
    expect(calcularMejorRacha([])).toBe(0);
    expect(calcularMejorRacha([2, 3, 0])).toBe(0);
  });
});

describe('StatsRepository', () => {
  it('calcula el resumen y el porcentaje de victorias', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: DatabaseService, useValue: new FakeDatabase() }],
    });

    const repo = TestBed.inject(StatsRepository);
    const resumen = await repo.resumen();

    expect(resumen.partidos).toBe(10);
    expect(resumen.victorias).toBe(6);
    expect(resumen.porcentajeVictorias).toBe(60);
    expect(resumen.promedioGolesAsistencias).toBe(1.7);
    expect(resumen.mejorRacha).toBe(3);
  });

  it('resumen y records pedidos a la vez leen la racha una sola vez', async () => {
    const db = new FakeDatabase();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: DatabaseService, useValue: db }] });

    const repo = TestBed.inject(StatsRepository);
    const [resumen, records] = await Promise.all([repo.resumen(), repo.records()]);

    expect(resumen.mejorRacha).toBe(3);
    expect(records.mejorRacha).toBe(3);
    expect(db.lecturasRacha).toBe(1);

    // Terminada la lectura no queda cacheada: la siguiente vuelve a consultar.
    await repo.records();
    expect(db.lecturasRacha).toBe(2);
  });
});
