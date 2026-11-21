import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { DatabaseService, ResultadoEjecucion } from '../database.service';
import { Fila } from '../mappers';
import { FinanciamientoRepository } from './financiamiento.repository';

class FakeDatabase {
  ejecutadas: { sql: string; valores: unknown[] }[] = [];
  respuestas: Fila[][] = [];

  async ejecutar(sql: string, valores: unknown[] = []): Promise<ResultadoEjecucion> {
    this.ejecutadas.push({ sql, valores });
    return { cambios: 1, ultimoId: 1 };
  }

  async consultar<T>(_sql: string): Promise<T[]> {
    return (this.respuestas.shift() ?? []) as T[];
  }
}

describe('FinanciamientoRepository', () => {
  it('calcula el resumen mensual contra el presupuesto', async () => {
    const db = new FakeDatabase();
    db.respuestas = [
      [{ ingresos: 0, gastos: 20000 }],
      [{ monto_centavos: 50000 }],
    ];
    TestBed.configureTestingModule({
      providers: [{ provide: DatabaseService, useValue: db }],
    });

    const repo = TestBed.inject(FinanciamientoRepository);
    const resumen = await repo.resumenMes('2026-10');

    expect(resumen.gastosCentavos).toBe(20000);
    expect(resumen.presupuestoCentavos).toBe(50000);
    expect(resumen.restanteCentavos).toBe(30000);
    expect(resumen.porcentajePresupuesto).toBeCloseTo(0.4);
  });

  it('guarda el presupuesto del mes con upsert', async () => {
    const db = new FakeDatabase();
    TestBed.configureTestingModule({
      providers: [{ provide: DatabaseService, useValue: db }],
    });

    const repo = TestBed.inject(FinanciamientoRepository);
    await repo.guardarPresupuesto('2026-10', 75000);

    expect(db.ejecutadas[0]?.sql).toContain('INSERT INTO presupuesto');
    expect(db.ejecutadas[0]?.sql).toContain('ON CONFLICT(mes)');
    expect(db.ejecutadas[0]?.valores).toContain('2026-10');
    expect(db.ejecutadas[0]?.valores).toContain(75000);
  });
});
