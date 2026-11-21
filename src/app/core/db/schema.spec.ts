import { describe, expect, it } from 'vitest';

import {
  CREAR_BUSQUEDA_FTS,
  MIGRACION_1,
  MIGRACION_3,
  PRAGMAS,
  TABLAS_MIGRACION_1,
} from './schema';

describe('esquema de la base de datos', () => {
  it('define los PRAGMAs obligatorios de la Fase 0', () => {
    expect(PRAGMAS).toContain('PRAGMA journal_mode = WAL;');
    expect(PRAGMAS).toContain('PRAGMA foreign_keys = ON;');
    expect(PRAGMAS).toContain('PRAGMA cache_size = -8192;');
    expect(PRAGMAS).toContain('PRAGMA auto_vacuum = INCREMENTAL;');
  });

  it('crea todas las tablas del MVP', () => {
    for (const tabla of TABLAS_MIGRACION_1) {
      expect(MIGRACION_1).toContain(`CREATE TABLE ${tabla} (`);
    }
  });

  it('incluye la cola de sincronizacion de partidos', () => {
    expect(MIGRACION_1).toContain('CREATE TABLE sync_dirty (');
    expect(MIGRACION_1).toContain("CHECK (operacion IN ('upsert','delete'))");
    expect(MIGRACION_1).toContain('CREATE UNIQUE INDEX idx_sync_uuid_operacion');
  });

  it('define los indices parciales de partidos y camisetas', () => {
    expect(MIGRACION_1).toContain('CREATE INDEX idx_partido_vigente_fecha');
    expect(MIGRACION_1).toContain('CREATE UNIQUE INDEX idx_camiseta_predeterminada');
    expect(MIGRACION_1).toContain("WHERE estado = 'borrador'");
  });

  it('define la tabla FTS5 y sus triggers', () => {
    expect(CREAR_BUSQUEDA_FTS).toContain('CREATE VIRTUAL TABLE partido_fts USING fts5(');
    expect(CREAR_BUSQUEDA_FTS).toContain('partido_fts_ai');
    expect(CREAR_BUSQUEDA_FTS).toContain('partido_fts_ad');
    expect(CREAR_BUSQUEDA_FTS).toContain('partido_fts_au');
  });

  it('agrega el presupuesto mensual con migracion numerada', () => {
    expect(MIGRACION_3).toContain('CREATE TABLE presupuesto (');
    expect(MIGRACION_3).toContain('mes TEXT NOT NULL UNIQUE');
    expect(MIGRACION_3).toContain('monto_centavos INTEGER NOT NULL');
    // UNIQUE(mes) ya crea el índice: idx_presupuesto_mes era redundante.
    expect(MIGRACION_3).not.toContain('CREATE INDEX idx_presupuesto_mes');
  });

  it('no repite índices que ya cubre un UNIQUE u otro índice', () => {
    expect(MIGRACION_1).not.toContain('idx_partido_uuid');
    expect(MIGRACION_1).not.toContain('idx_foto_entidad');
    expect(MIGRACION_1).not.toContain('idx_recordatorio_fecha');
    expect(MIGRACION_1).toContain('camiseta(nombre COLLATE NOCASE)');
    expect(PRAGMAS.some((pragma) => pragma.includes('mmap_size'))).toBe(false);
  });

  it('el trigger FTS de update sólo mira las columnas indexadas', () => {
    expect(CREAR_BUSQUEDA_FTS).toContain(
      'AFTER UPDATE OF rival_nombre, comentario_personal, tags, eventos_clave, lo_mejor, que_mejorar',
    );
  });
});
