import { Injectable, inject } from '@angular/core';
import type { capSQLiteSet } from '@capacitor-community/sqlite';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';

import { DatabaseService } from '../db/database.service';
import { Fila, numero } from '../db/mappers';
import { NORMALIZAR_FECHA_HORA, VERSION_ESQUEMA_3 } from '../db/schema';
import { SettingsService } from '../settings/settings.service';

const FORMATO = 'mifutbol-backup';
const VERSION_FORMATO = 1;
/** Se toma del esquema para que un backup viejo no quede inservible al migrar. */
const VERSION_ESQUEMA = VERSION_ESQUEMA_3;
const CLAVE_CIFRADO = 'backup_key';
const CLAVE_ULTIMO = 'ultimo_backup';
const MAX_BACKUPS = 3;
const TAMANO_LOTE = 500;
const TABLAS = [
  'perfil',
  'settings',
  'cancha',
  'camiseta',
  'botin',
  'equipo',
  'partido',
  'foto',
  'lesion',
  'financiamiento',
  'presupuesto',
  'recordatorio',
  'sync_conflictos',
] as const;

type Tabla = (typeof TABLAS)[number];

export interface BackupInfo {
  ruta: string;
  creadoEn: string;
  bytes: number;
}

export interface ResumenAlmacenamiento {
  dbBytes: number;
  fotos: number;
  fotosBytes: number;
  backups: number;
  backupsBytes: number;
}

interface ContenidoBackup {
  formato: string;
  version: number;
  esquema: number;
  creadoEn: string;
  cifrado: boolean;
  iv?: string;
  data: string;
}

@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly db = inject(DatabaseService);
  private readonly settings = inject(SettingsService);

  async autoBackupSiCorresponde(): Promise<BackupInfo | null> {
    const ultimo = await this.settings.obtener(CLAVE_ULTIMO);
    const vencido =
      !ultimo || Date.now() - new Date(ultimo).getTime() >= 24 * 60 * 60 * 1000;
    if (!vencido && this.db.escrituras() < 20) {
      return null;
    }
    return this.crearBackup(true);
  }

  async crearBackup(cifrado = true): Promise<BackupInfo> {
    const datos = await this.exportarDatos();
    const payload = JSON.stringify({
      formato: FORMATO,
      version: VERSION_FORMATO,
      esquema: VERSION_ESQUEMA,
      creadoEn: new Date().toISOString(),
      datos,
    });
    const comprimido = await this.comprimir(payload);
    const contenido: ContenidoBackup = cifrado
      ? {
          formato: FORMATO,
          version: VERSION_FORMATO,
          esquema: VERSION_ESQUEMA,
          creadoEn: new Date().toISOString(),
          cifrado: true,
          ...(await this.cifrar(comprimido)),
        }
      : {
          formato: FORMATO,
          version: VERSION_FORMATO,
          esquema: VERSION_ESQUEMA,
          creadoEn: new Date().toISOString(),
          cifrado: false,
          data: aBase64(comprimido),
        };

    const texto = JSON.stringify(contenido);
    const nombre = this.nombreArchivo();
    const ruta = `backups/${nombre}`;
    await Filesystem.writeFile({
      path: ruta,
      data: texto,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    await this.rotarBackups();

    const creadoEn = contenido.creadoEn;
    await this.settings.guardar(CLAVE_ULTIMO, creadoEn);
    // El texto es JSON de campos ASCII (formato, fecha ISO y base64): cada
    // carácter ocupa un byte en UTF-8, no hace falta codificarlo para medirlo.
    return { ruta, creadoEn, bytes: texto.length };
  }

  async listarBackups(): Promise<{ nombre: string; bytes: number }[]> {
    try {
      const { files } = await Filesystem.readdir({
        path: 'backups',
        directory: Directory.Data,
      });
      const backups = await Promise.all(
        files
          .filter((file) => file.name.endsWith('.json.enc'))
          .map(async (file) => {
            try {
              const info = await Filesystem.stat({
                path: `backups/${file.name}`,
                directory: Directory.Data,
              });
              return { nombre: file.name, bytes: info.size };
            } catch {
              return { nombre: file.name, bytes: 0 };
            }
          }),
      );
      return backups.sort((a, b) => a.nombre.localeCompare(b.nombre));
    } catch {
      return [];
    }
  }

  async restaurarUltimo(): Promise<number> {
    const backups = await this.listarBackups();
    const ultimo = backups.at(-1);
    if (!ultimo) {
      throw new Error('No hay backups para restaurar.');
    }
    return this.restaurar(`backups/${ultimo.nombre}`);
  }

  async restaurar(ruta: string): Promise<number> {
    const { data } = await Filesystem.readFile({
      path: ruta,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
    const texto = typeof data === 'string' ? data : await data.text();
    const contenido = JSON.parse(texto) as ContenidoBackup;

    if (contenido.formato !== FORMATO || contenido.version > VERSION_FORMATO) {
      throw new Error('El backup no es compatible.');
    }
    if (contenido.esquema > VERSION_ESQUEMA) {
      throw new Error('El backup pertenece a una versión más nueva.');
    }

    const bytes = contenido.cifrado
      ? await this.descifrar(contenido.iv ?? '', contenido.data)
      : desdeBase64(contenido.data);
    const json = await this.descomprimir(bytes);
    const payload = JSON.parse(json) as {
      formato: string;
      esquema: number;
      datos: Record<string, Fila[]>;
    };
    if (payload.formato !== FORMATO || payload.esquema > VERSION_ESQUEMA) {
      throw new Error('El contenido del backup no es compatible.');
    }

    await this.crearBackup(true);
    return this.importarDatos(payload.datos);
  }

  async compartirUltimo(): Promise<void> {
    const backups = await this.listarBackups();
    const ultimo = backups.at(-1);
    if (!ultimo) {
      throw new Error('No hay backups para compartir.');
    }
    const { uri } = await Filesystem.getUri({
      path: `backups/${ultimo.nombre}`,
      directory: Directory.Data,
    });
    await Share.share({
      title: 'Backup de MiFutbolMobile',
      text: 'Backup cifrado de MiFutbolMobile.',
      url: uri,
      dialogTitle: 'Compartir backup',
    });
  }

  async resumenAlmacenamiento(): Promise<ResumenAlmacenamiento> {
    const paginas = await this.db.consultar<Fila>('PRAGMA page_count;');
    const tamano = await this.db.consultar<Fila>('PRAGMA page_size;');
    const fotos = await this.db.consultar<Fila>(
      'SELECT COUNT(*) AS total, COALESCE(SUM(bytes), 0) AS bytes FROM foto;',
    );
    const backups = await this.listarBackups();

    return {
      dbBytes: numero(paginas[0] ?? {}, 'page_count') * numero(tamano[0] ?? {}, 'page_size'),
      fotos: numero(fotos[0] ?? {}, 'total'),
      fotosBytes: numero(fotos[0] ?? {}, 'bytes'),
      backups: backups.length,
      backupsBytes: backups.reduce((total, item) => total + item.bytes, 0),
    };
  }

  private async exportarDatos(): Promise<Record<string, Fila[]>> {
    const datos: Record<string, Fila[]> = {};
    for (const tabla of TABLAS) {
      const columnas = await this.columnas(tabla);
      if (columnas.length === 0) {
        datos[tabla] = [];
        continue;
      }
      const seleccion = columnas.map((columna) => `"${columna}"`).join(', ');
      datos[tabla] = await this.db.consultar<Fila>(
        `SELECT ${seleccion} FROM "${tabla}";`,
      );
    }
    return datos;
  }

  private async importarDatos(datos: Record<string, Fila[]>): Promise<number> {
    let filas = 0;
    await this.db.transaccionAislada(async (con) => {
      const db = con(this.db);
      for (const tabla of [...TABLAS].reverse()) {
        await db.ejecutar(`DELETE FROM "${tabla}";`);
      }

      // Inserciones en lotes (una llamada al plugin cada ~500 filas) dentro de
      // la misma transacción; el orden de TABLAS respeta las claves foráneas.
      let lote: capSQLiteSet[] = [];
      for (const tabla of TABLAS) {
        const registros = datos[tabla] ?? [];
        for (const registro of registros) {
          const columnas = Object.keys(registro);
          if (columnas.length === 0) {
            continue;
          }
          const nombres = columnas.map((columna) => `"${columna}"`).join(', ');
          const marcadores = columnas.map(() => '?').join(', ');
          lote.push({
            statement: `INSERT INTO "${tabla}" (${nombres}) VALUES (${marcadores});`,
            values: columnas.map((columna) => registro[columna]),
          });
          filas += 1;
          if (lote.length >= TAMANO_LOTE) {
            await db.ejecutarLote(lote);
            lote = [];
          }
        }
      }
      await db.ejecutarLote(lote);
      // Un backup anterior al sync v2 trae `fecha_hora` en UTC: se pasa a hora local.
      await db.ejecutar(NORMALIZAR_FECHA_HORA);
    });
    return filas;
  }

  private async columnas(tabla: Tabla): Promise<string[]> {
    const filas = await this.db.consultar<Fila>(`PRAGMA table_info("${tabla}");`);
    return filas
      .map((fila) => (typeof fila['name'] === 'string' ? fila['name'] : ''))
      .filter((nombre) => nombre !== '' && nombre !== 'sql_deleted');
  }

  private async rotarBackups(): Promise<void> {
    const backups = await this.listarBackups();
    const sobrantes = backups.slice(0, Math.max(0, backups.length - MAX_BACKUPS));
    for (const backup of sobrantes) {
      await Filesystem.deleteFile({
        path: `backups/${backup.nombre}`,
        directory: Directory.Data,
      }).catch(() => undefined);
    }
  }

  private nombreArchivo(): string {
    const ahora = new Date();
    const fecha = [
      ahora.getFullYear(),
      String(ahora.getMonth() + 1).padStart(2, '0'),
      String(ahora.getDate()).padStart(2, '0'),
    ].join('');
    const hora = [
      String(ahora.getHours()).padStart(2, '0'),
      String(ahora.getMinutes()).padStart(2, '0'),
      String(ahora.getSeconds()).padStart(2, '0'),
    ].join('');
    return `mifutbol-${fecha}-${hora}.json.enc`;
  }

  private async cifrar(bytes: Uint8Array): Promise<{ iv: string; data: string }> {
    const clave = await this.obtenerClave();
    const iv = new Uint8Array(new ArrayBuffer(12));
    crypto.getRandomValues(iv);
    const cifrado = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      clave,
      bytes.buffer as ArrayBuffer,
    );
    return {
      iv: aBase64(iv),
      data: aBase64(new Uint8Array(cifrado)),
    };
  }

  private async descifrar(ivBase64: string, dataBase64: string): Promise<Uint8Array> {
    const clave = await this.obtenerClave();
    const iv = desdeBase64(ivBase64);
    const descifrado = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      clave,
      desdeBase64(dataBase64).buffer as ArrayBuffer,
    );
    return new Uint8Array(descifrado);
  }

  private async obtenerClave(): Promise<CryptoKey> {
    const { value } = await Preferences.get({ key: CLAVE_CIFRADO }).catch(() => ({
      value: null,
    }));
    let bytes: Uint8Array;
    if (value) {
      bytes = desdeBase64(value);
    } else {
      bytes = new Uint8Array(new ArrayBuffer(32));
      crypto.getRandomValues(bytes as Uint8Array<ArrayBuffer>);
      await Preferences.set({ key: CLAVE_CIFRADO, value: aBase64(bytes) });
    }
    return crypto.subtle.importKey('raw', bytes.buffer as ArrayBuffer, 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
  }

  private async comprimir(texto: string): Promise<Uint8Array> {
    const bytes = new TextEncoder().encode(texto);
    if (typeof CompressionStream === 'undefined') {
      return bytes;
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  private async descomprimir(bytes: Uint8Array): Promise<string> {
    if (typeof DecompressionStream === 'undefined') {
      return new TextDecoder().decode(bytes);
    }
    const stream = new Blob([bytes.buffer as ArrayBuffer])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).text();
  }
}

/** Por bloques de 32 KB: el spread de un backup entero excedería la pila. */
export function aBase64(bytes: Uint8Array): string {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binario);
}

export function desdeBase64(valor: string): Uint8Array<ArrayBuffer> {
  const binario = atob(valor);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return bytes;
}
