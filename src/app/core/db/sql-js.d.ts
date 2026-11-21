/**
 * Declaraciones mínimas de sql.js (el paquete no publica tipos propios).
 * Sólo las usan los tests que ejecutan el esquema real contra SQLite.
 */
declare module 'sql.js' {
  export interface ResultadoConsultaSqlJs {
    columns: string[];
    values: unknown[][];
  }

  export interface SentenciaSqlJs {
    bind(valores?: unknown[]): boolean;
    step(): boolean;
    getAsObject(): Record<string, unknown>;
    free(): boolean;
  }

  export interface BaseSqlJs {
    exec(sql: string): ResultadoConsultaSqlJs[];
    run(sql: string, valores?: unknown[]): void;
    prepare(sql: string): SentenciaSqlJs;
    close(): void;
    export(): Uint8Array;
  }

  export interface SqlJsStatic {
    Database: new (datos?: Uint8Array | null) => BaseSqlJs;
  }

  export interface SqlJsConfig {
    wasmBinary?: Uint8Array;
    locateFile?: (archivo: string) => string;
  }

  const initSqlJs: (config?: SqlJsConfig) => Promise<SqlJsStatic>;
  export default initSqlJs;
}

/**
 * Variante asm.js (sin wasm): el build de tests no puede leer el .wasm del
 * disco, así que se usa esta distribución pura JavaScript.
 */
declare module 'sql.js/dist/sql-asm.js' {
  const initSqlJs: (
    config?: import('sql.js').SqlJsConfig,
  ) => Promise<import('sql.js').SqlJsStatic>;
  export default initSqlJs;
}
