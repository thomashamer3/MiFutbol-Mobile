import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { DatabaseService } from '../db/database.service';
import { BackupService, aBase64, desdeBase64 } from './backup.service';

describe('BackupService', () => {
  it('base64 de ida y vuelta conserva los bytes 0-255 y buffers > 0x8000', () => {
    const todos = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(desdeBase64(aBase64(todos))).toEqual(todos);
    expect(aBase64(todos)).toBe(btoa(String.fromCharCode(...todos)));

    const grande = Uint8Array.from({ length: 0x8000 * 3 + 17 }, (_, i) => (i * 31) % 256);
    expect(desdeBase64(aBase64(grande))).toEqual(grande);
  });

  it('restaura en lotes de 500 filas dentro de una sola transacción', async () => {
    const llamadas: string[] = [];
    let enTransaccion = false;
    const lotes: number[] = [];
    const db = {
      escrituras: () => 0,
      transaccion: async <T>(trabajo: () => Promise<T>): Promise<T> => {
        enTransaccion = true;
        try {
          return await trabajo();
        } finally {
          enTransaccion = false;
        }
      },
      transaccionAislada: <T>(trabajo: (con: <S>(s: S) => S) => Promise<T>): Promise<T> =>
        db.transaccion(() => trabajo((s) => s)),
      ejecutar: async (sql: string) => {
        llamadas.push(`${enTransaccion}:${sql.split(' ')[0]}`);
        return { cambios: 0, ultimoId: null };
      },
      ejecutarLote: async (set: unknown[]) => {
        expect(enTransaccion).toBe(true);
        if (set.length > 0) {
          lotes.push(set.length);
        }
        return { cambios: set.length, ultimoId: null };
      },
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: DatabaseService, useValue: db }] });
    const servicio = TestBed.inject(BackupService);

    const partido = Array.from({ length: 1001 }, (_, i) => ({ id: i + 1, uuid: `p-${i}` }));
    const importarDatos = (
      servicio as unknown as { importarDatos(d: Record<string, unknown[]>): Promise<number> }
    ).importarDatos.bind(servicio);
    const filas = await importarDatos({ partido, settings: [{ clave: 'a', valor: '1' }] });

    expect(filas).toBe(1002);
    expect(lotes).toEqual([500, 500, 2]);
    // DELETE de cada tabla y, al final, la normalización de fecha_hora (sync v2), todo en la transacción.
    expect(llamadas.slice(0, -1).every((llamada) => llamada === 'true:DELETE')).toBe(true);
    expect(llamadas.at(-1)).toBe('true:UPDATE');
  });
});
