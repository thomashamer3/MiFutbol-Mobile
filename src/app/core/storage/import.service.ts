import { Injectable, inject } from '@angular/core';

import { ResultadoPartido, TipoPartido } from '../../shared/models/entidades';
import { BotinRepository } from '../db/repositories/botin.repository';
import { CamisetaRepository } from '../db/repositories/camiseta.repository';
import { CanchaRepository } from '../db/repositories/cancha.repository';
import { EquipoRepository } from '../db/repositories/equipo.repository';
import { FinanciamientoRepository } from '../db/repositories/financiamiento.repository';
import { LesionRepository } from '../db/repositories/lesion.repository';
import { PartidoRepository } from '../db/repositories/partido.repository';
import { PerfilRepository } from '../db/repositories/perfil.repository';
import { RecordatorioRepository } from '../db/repositories/recordatorio.repository';
import { DatabaseService } from '../db/database.service';
import { Fila } from '../db/mappers';
import { fechaHoraLocal } from '../utils/fechas';

export interface ResultadoImportacion {
  importados: number;
  omitidos: number;
  errores: string[];
}

type Registro = Record<string, unknown>;

interface Mapas {
  canchas: Map<string, number>;
  camisetas: Map<string, number>;
  equipos: Map<string, number>;
  botines: Map<string, number>;
}

interface Catalogos {
  canchas: Registro[];
  camisetas: Registro[];
  equipos: Registro[];
  botines: Registro[];
}

const RESULTADOS: Record<string, ResultadoPartido> = {
  victoria: 1,
  ganado: 1,
  win: 1,
  empate: 2,
  empatado: 2,
  draw: 2,
  derrota: 3,
  perdido: 3,
  loss: 3,
};

const CLIMAS: Record<string, number> = {
  despejado: 1,
  soleado: 1,
  nublado: 2,
  lluvia: 3,
  lluvioso: 3,
  llovizna: 3,
  ventoso: 4,
  viento: 4,
  frio: 5,
  'mucho frio': 5,
  calor: 6,
  'mucho calor': 6,
  'cancha inundada': 3,
};

const DIAS: Record<string, number> = {
  madrugada: 1,
  manana: 2,
  mediodia: 3,
  tarde: 4,
  atardecer: 5,
  noche: 6,
};

@Injectable({ providedIn: 'root' })
export class ImportService {
  private readonly db = inject(DatabaseService);
  private readonly perfiles = inject(PerfilRepository);
  private readonly canchas = inject(CanchaRepository);
  private readonly camisetas = inject(CamisetaRepository);
  private readonly equipos = inject(EquipoRepository);
  private readonly botines = inject(BotinRepository);
  private readonly partidos = inject(PartidoRepository);
  private readonly lesiones = inject(LesionRepository);
  private readonly financiamientos = inject(FinanciamientoRepository);
  private readonly recordatorios = inject(RecordatorioRepository);

  async importarJson(texto: string): Promise<ResultadoImportacion> {
    const datos = JSON.parse(texto) as Registro | Registro[];
    // Una sola transacción para todo el archivo; cada registro va en su propio
    // SAVEPOINT para que uno fallido se deshaga solo y la importación siga.
    return this.db.transaccionAislada((con) => con(this).importarDatos(datos));
  }

  private async importarDatos(datos: Registro | Registro[]): Promise<ResultadoImportacion> {
    const resultado: ResultadoImportacion = { importados: 0, omitidos: 0, errores: [] };

    if (Array.isArray(datos)) {
      const partidos = datos.filter((item): item is Registro => this.esRegistro(item));
      const catalogos = this.catalogosDesdePartidos(partidos);
      const mapas = await this.importarCatalogos(catalogos, resultado);
      await this.importarPartidos(partidos, mapas, resultado);
      return resultado;
    }

    const partidos = this.lista(datos, ['partidos', 'partido']);
    const derivados = this.catalogosDesdePartidos(partidos);
    const catalogos: Catalogos = {
      canchas: this.unir(derivados.canchas, this.lista(datos, ['canchas', 'cancha'])),
      camisetas: this.unir(derivados.camisetas, this.lista(datos, ['camisetas', 'camiseta'])),
      equipos: this.unir(derivados.equipos, this.lista(datos, ['equipos', 'equipo'])),
      botines: this.unir(derivados.botines, this.lista(datos, ['botines', 'botin'])),
    };

    await this.importarPerfil(datos, resultado);
    const mapas = await this.importarCatalogos(catalogos, resultado);
    await this.importarPartidos(partidos, mapas, resultado);
    await this.importarLesiones(this.lista(datos, ['lesiones', 'lesion']), mapas, resultado);
    await this.importarFinanzas(
      this.lista(datos, ['financiamiento', 'finanzas', 'movimientos']),
      resultado,
    );
    await this.importarRecordatorios(
      this.lista(datos, ['recordatorios', 'recordatorio']),
      resultado,
    );

    return resultado;
  }

  private async importarPerfil(
    datos: Registro,
    resultado: ResultadoImportacion,
  ): Promise<void> {
    const perfil = datos['perfil'];
    if (!this.esRegistro(perfil)) {
      return;
    }
    const nombre = this.texto(perfil, ['nombre', 'name']).trim();
    if (!nombre) {
      return;
    }
    await this.perfiles.guardar({ nombre });
  }

  private async importarCatalogos(
    catalogos: Catalogos,
    resultado: ResultadoImportacion,
  ): Promise<Mapas> {
    const canchasExistentes = await this.canchas.listar({ incluirInactivas: true });
    const camisetasExistentes = await this.camisetas.listar({ incluirInactivas: true });
    const equiposExistentes = await this.equipos.listar({ incluirInactivos: true });
    const botinesExistentes = await this.botines.listar({ incluirInactivos: true });

    const mapas: Mapas = {
      canchas: new Map(canchasExistentes.map((item) => [this.clave(item.nombre), item.id])),
      camisetas: new Map(camisetasExistentes.map((item) => [this.clave(item.nombre), item.id])),
      equipos: new Map(equiposExistentes.map((item) => [this.clave(item.nombre), item.id])),
      botines: new Map(botinesExistentes.map((item) => [this.clave(item.nombre), item.id])),
    };

    for (const registro of catalogos.canchas) {
      await this.punto('SAVEPOINT');
      try {
        const nombre = this.texto(registro, ['nombre', 'name']).trim();
        const clave = this.clave(nombre);
        if (!clave || mapas.canchas.has(clave)) {
          resultado.omitidos += 1;
          continue;
        }
        const creada = await this.canchas.crear({
          nombre,
          telefono: this.texto(registro, ['telefono', 'phone']),
          direccion: this.texto(registro, ['direccion', 'address']),
          localidad: this.texto(registro, ['localidad', 'ciudad', 'city']),
          latitud: this.numeroNulo(registro, ['latitud', 'lat']),
          longitud: this.numeroNulo(registro, ['longitud', 'lng', 'lon']),
          tipoCancha: this.texto(registro, ['tipoCancha', 'tipo_cancha']),
          superficie: this.texto(registro, ['superficie', 'surface']),
          techadaEstado: this.texto(registro, ['techadaEstado', 'techada', 'techo']) || 'NO SE',
          tieneIluminacion: this.booleano(registro, ['tieneIluminacion', 'iluminacion', 'tiene_iluminacion']),
          horarioAperturaMin: this.numeroConDefecto(registro, ['horarioAperturaMin', 'horario_apertura_min'], -1),
          horarioCierreMin: this.numeroConDefecto(registro, ['horarioCierreMin', 'horario_cierre_min'], -1),
          precioHoraDiaCentavos: this.numero(registro, [
            'precioHoraDiaCentavos',
            'precio_hora_dia_centavos',
          ]),
          precioHoraNocheCentavos: this.numero(registro, [
            'precioHoraNocheCentavos',
            'precio_hora_noche_centavos',
          ]),
          tieneVestuarios: this.booleano(registro, ['tieneVestuarios', 'vestuarios', 'tiene_vestuarios']),
          tieneDuchas: this.booleano(registro, ['tieneDuchas', 'duchas', 'tiene_duchas']),
          tieneBuffet: this.booleano(registro, ['tieneBuffet', 'buffet', 'tiene_buffet']),
          tieneEstacionamiento: this.booleano(registro, [
            'tieneEstacionamiento',
            'estacionamiento',
            'tiene_estacionamiento',
          ]),
          cantidadCanchas: this.numeroConDefecto(registro, ['cantidadCanchas', 'cantidad_canchas'], 1),
          tieneGrabacion: this.booleano(registro, ['tieneGrabacion', 'grabacion', 'tiene_grabacion']),
          estado: this.texto(registro, ['estado']),
          descripcion: this.texto(registro, ['descripcion', 'description']),
          imagenRuta: '',
          activa: this.booleano(registro, ['activa', 'active'], true),
        });
        mapas.canchas.set(clave, creada.id);
        resultado.importados += 1;
      } catch {
        await this.punto('ROLLBACK TO');
        resultado.errores.push(`Cancha: ${this.texto(registro, ['nombre', 'name'])}`);
      } finally {
        await this.punto('RELEASE');
      }
    }

    for (const registro of catalogos.camisetas) {
      await this.punto('SAVEPOINT');
      try {
        const nombre = this.texto(registro, ['nombre', 'name']).trim();
        const clave = this.clave(nombre);
        if (!clave || mapas.camisetas.has(clave)) {
          resultado.omitidos += 1;
          continue;
        }
        const creada = await this.camisetas.crear({
          nombre,
          colorPrincipal: this.texto(registro, ['colorPrincipal', 'color_principal']),
          colorSecundario: this.texto(registro, ['colorSecundario', 'color_secundario']),
          marca: this.texto(registro, ['marca', 'brand']),
          modelo: this.texto(registro, ['modelo', 'model']),
          temporada: this.texto(registro, ['temporada', 'season']),
          estadoFisico: this.texto(registro, ['estadoFisico', 'estado_fisico']),
          fechaCompra: this.texto(registro, ['fechaCompra', 'fecha_compra']),
          costoCentavos: this.numero(registro, ['costoCentavos', 'costo_centavos', 'costo']),
          observaciones: this.texto(registro, ['observaciones', 'notes']),
          proveedor: this.texto(registro, ['proveedor', 'provider']),
          fueRegalo: this.booleano(registro, ['fueRegalo', 'fue_regalo']),
          regaloDe: this.texto(registro, ['regaloDe', 'regalo_de']),
          imagenRuta: '',
          activa: this.booleano(registro, ['activa', 'active'], true),
        });
        mapas.camisetas.set(clave, creada.id);
        resultado.importados += 1;
      } catch {
        await this.punto('ROLLBACK TO');
        resultado.errores.push(`Camiseta: ${this.texto(registro, ['nombre', 'name'])}`);
      } finally {
        await this.punto('RELEASE');
      }
    }

    for (const registro of catalogos.equipos) {
      await this.punto('SAVEPOINT');
      try {
        const nombre = this.texto(registro, ['nombre', 'name']).trim();
        const clave = this.clave(nombre);
        if (!clave || mapas.equipos.has(clave)) {
          resultado.omitidos += 1;
          continue;
        }
        const creado = await this.equipos.crear({
          nombre,
          tipo: this.numero(registro, ['tipo']) === 2 ? 2 : 1,
          tipoFutbol: this.formato(this.numero(registro, ['tipoFutbol', 'tipo_futbol'])),
          imagenRuta: '',
          activa: this.booleano(registro, ['activa', 'active'], true),
        });
        mapas.equipos.set(clave, creado.id);
        resultado.importados += 1;
      } catch {
        await this.punto('ROLLBACK TO');
        resultado.errores.push(`Equipo: ${this.texto(registro, ['nombre', 'name'])}`);
      } finally {
        await this.punto('RELEASE');
      }
    }

    for (const registro of catalogos.botines) {
      await this.punto('SAVEPOINT');
      try {
        const nombre = this.texto(registro, ['nombre', 'name']).trim();
        const clave = this.clave(nombre);
        if (!clave || mapas.botines.has(clave)) {
          resultado.omitidos += 1;
          continue;
        }
        const creado = await this.botines.crear({
          nombre,
          marca: this.texto(registro, ['marca', 'brand']),
          modelo: this.texto(registro, ['modelo', 'model']),
          talla: this.texto(registro, ['talla', 'size']),
          superficie: this.texto(registro, ['superficie', 'surface']),
          estadoFisico: this.texto(registro, ['estadoFisico', 'estado_fisico']),
          fechaCompra: this.texto(registro, ['fechaCompra', 'fecha_compra']),
          costoCentavos: this.numero(registro, ['costoCentavos', 'costo_centavos', 'costo']),
          imagenRuta: '',
          activa: this.booleano(registro, ['activa', 'active'], true),
        });
        mapas.botines.set(clave, creado.id);
        resultado.importados += 1;
      } catch {
        await this.punto('ROLLBACK TO');
        resultado.errores.push(`Botín: ${this.texto(registro, ['nombre', 'name'])}`);
      } finally {
        await this.punto('RELEASE');
      }
    }

    return mapas;
  }

  private async importarPartidos(
    registros: Registro[],
    mapas: Mapas,
    resultado: ResultadoImportacion,
  ): Promise<void> {
    for (const registro of registros) {
      await this.punto('SAVEPOINT');
      try {
        const canchaId = this.resolverId(registro, ['canchaId', 'cancha_id'], ['cancha', 'canchaNombre', 'cancha_nombre'], mapas.canchas);
        const camisetaId = this.resolverId(registro, ['camisetaId', 'camiseta_id'], ['camiseta', 'camisetaNombre', 'camiseta_nombre'], mapas.camisetas);
        // Partido: hora local "YYYY-MM-DDTHH:MM" (contrato de sync v2).
        const fechaHora = fechaHoraLocal(
          this.fechaHora(registro['fechaHora'] ?? registro['fecha_hora'] ?? registro['fecha']),
        );
        const goles = this.numero(registro, ['goles']);
        const asistencias = this.numero(registro, ['asistencias']);

        if (!canchaId || !camisetaId) {
          resultado.errores.push(`Partido sin cancha o camiseta: ${fechaHora}`);
          continue;
        }

        const duplicado = await this.db.consultar<Fila>(
          `SELECT id FROM partido
           WHERE eliminado = 0 AND cancha_id = ? AND camiseta_id = ? AND fecha_hora = ?
           LIMIT 1;`,
          [canchaId, camisetaId, fechaHora],
        );
        if (duplicado[0]) {
          resultado.omitidos += 1;
          continue;
        }

        const equipoId = this.resolverId(registro, ['equipoId', 'equipo_id'], ['equipo', 'equipoNombre', 'equipo_nombre'], mapas.equipos);
        const botinId = this.resolverId(registro, ['botinId', 'botin_id'], ['botin', 'botinNombre', 'botin_nombre'], mapas.botines);

        await this.partidos.crear(
          {
            canchaId,
            camisetaId,
            equipoId: equipoId || null,
            botinId: botinId || null,
            fechaHora,
            goles,
            asistencias,
            resultado: this.resultado(registro['resultado']),
            golesEquipo: this.numeroConDefecto(registro, ['golesEquipo', 'goles_equipo'], -1),
            golesRival: this.numeroConDefecto(registro, ['golesRival', 'goles_rival'], -1),
            diferenciaGol: this.numero(registro, ['diferenciaGol', 'diferencia_gol']),
            rendimientoGeneral: this.numero(registro, ['rendimientoGeneral', 'rendimiento_general']),
            cansancio: this.numero(registro, ['cansancio']),
            estadoAnimo: this.numero(registro, ['estadoAnimo', 'estado_animo']),
            comentarioPersonal: this.texto(registro, ['comentarioPersonal', 'comentario_personal', 'comentario']),
            clima: this.clima(registro['clima']),
            dia: this.dia(registro['dia']),
            precioCentavos: this.precioCentavos(registro),
            tipoPartido: this.tipoPartido(registro['tipoPartido'] ?? registro['tipo_partido']),
            rivalNombre: this.texto(registro, ['rivalNombre', 'rival_nombre', 'rival']),
            tipoRival: this.texto(registro, ['tipoRival', 'tipo_rival']),
            posicionJugada: this.texto(registro, ['posicionJugada', 'posicion_jugada']),
            minutosJugados: this.numero(registro, ['minutosJugados', 'minutos_jugados']),
            intensidad: this.numero(registro, ['intensidad']),
            esfuerzoPercibido: this.numero(registro, ['esfuerzoPercibido', 'esfuerzo_percibido']),
            condicionCancha: this.texto(registro, ['condicionCancha', 'condicion_cancha']),
            estadoCancha: this.numero(registro, ['estadoCancha', 'estado_cancha']),
            arbitraje: this.texto(registro, ['arbitraje']),
            arbitrajeScore: this.numero(registro, ['arbitrajeScore', 'arbitraje_score']),
            eventosClave: this.texto(registro, ['eventosClave', 'eventos_clave']),
            ratingTecnico: this.numero(registro, ['ratingTecnico', 'rating_tecnico']),
            ratingFisico: this.numero(registro, ['ratingFisico', 'rating_fisico']),
            ratingMental: this.numero(registro, ['ratingMental', 'rating_mental']),
            formatoPartido: this.texto(registro, ['formatoPartido', 'formato_partido']),
            tarjeta: this.numeroConDefecto(registro, ['tarjeta'], 1),
            golesEnContra: this.numero(registro, ['golesEnContra', 'goles_en_contra']),
            dolorFisico: this.numero(registro, ['dolorFisico', 'dolor_fisico']),
            temperaturaC: this.numeroOpcional(registro, ['temperaturaC', 'temperatura_c']),
            loMejor: this.texto(registro, ['loMejor', 'lo_mejor']),
            queMejorar: this.texto(registro, ['queMejorar', 'que_mejorar']),
            tags: this.texto(registro, ['tags']),
            golesDetalle: this.texto(registro, ['golesDetalle', 'goles_detalle']),
            asistenciasDetalle: this.texto(registro, ['asistenciasDetalle', 'asistencias_detalle']),
            atajasteTodoElPartido: this.atajaste(registro['atajasteTodoElPartido'] ?? registro['atajaste_todo_el_partido']),
            precipMm: this.numeroOpcional(registro, ['precipMm', 'precip_mm']),
            windKmh: this.numeroOpcional(registro, ['windKmh', 'wind_kmh']),
            weatherCode: this.numeroOpcional(registro, ['weatherCode', 'weather_code']),
            apparentTempC: this.numeroOpcional(registro, ['apparentTempC', 'apparent_temp_c']),
            climaJson: this.texto(registro, ['climaJson', 'clima_json']),
            estado: this.texto(registro, ['estado']).toLowerCase() === 'borrador' ? 'borrador' : 'finalizado',
            favorito: this.booleano(registro, ['favorito'], false),
          },
          { origen: 'import', sincronizarFinanzas: false },
        );
        resultado.importados += 1;
      } catch {
        await this.punto('ROLLBACK TO');
        resultado.errores.push(
          `Partido: ${this.texto(registro, ['fechaHora', 'fecha_hora', 'fecha'])}`,
        );
      } finally {
        await this.punto('RELEASE');
      }
    }
  }

  private async importarLesiones(
    registros: Registro[],
    mapas: Mapas,
    resultado: ResultadoImportacion,
  ): Promise<void> {
    for (const registro of registros) {
      await this.punto('SAVEPOINT');
      try {
        const tipo = this.texto(registro, ['tipo', 'type']).trim();
        const descripcion = this.texto(registro, ['descripcion', 'description']).trim();
        const fecha = this.fechaDia(registro['fecha']);
        if (!tipo || !descripcion || !fecha) {
          resultado.omitidos += 1;
          continue;
        }

        const duplicado = await this.db.consultar<Fila>(
          `SELECT id FROM lesion
           WHERE eliminado = 0 AND tipo = ? AND fecha = ? AND descripcion = ? LIMIT 1;`,
          [tipo, fecha, descripcion],
        );
        if (duplicado[0]) {
          resultado.omitidos += 1;
          continue;
        }

        const camisetaId = this.resolverId(
          registro,
          ['camisetaId', 'camiseta_id'],
          ['camiseta', 'camisetaNombre', 'camiseta_nombre'],
          mapas.camisetas,
        );

        await this.lesiones.crear({
          tipo,
          descripcion,
          fecha,
          camisetaId: camisetaId || null,
          estado: this.texto(registro, ['estado']) || 'Activa',
        });
        resultado.importados += 1;
      } catch {
        await this.punto('ROLLBACK TO');
        resultado.errores.push(`Lesión: ${this.texto(registro, ['tipo', 'type'])}`);
      } finally {
        await this.punto('RELEASE');
      }
    }
  }

  private async importarFinanzas(
    registros: Registro[],
    resultado: ResultadoImportacion,
  ): Promise<void> {
    for (const registro of registros) {
      await this.punto('SAVEPOINT');
      try {
        const descripcion = this.texto(registro, ['descripcion', 'description']).trim();
        const montoCentavos = this.montoCentavos(registro);
        const fecha = this.fechaDia(registro['fecha']);
        if (!descripcion || !fecha || montoCentavos <= 0) {
          resultado.omitidos += 1;
          continue;
        }

        const tipo = this.tipoFinanciamiento(registro['tipo']);
        const categoria = this.categoriaFinanciamiento(registro['categoria']);

        await this.financiamientos.crear({
          fecha,
          tipo,
          categoria,
          descripcion,
          montoCentavos,
          itemEspecifico: this.texto(registro, ['itemEspecifico', 'item_especifico']),
        });
        resultado.importados += 1;
      } catch {
        await this.punto('ROLLBACK TO');
        resultado.errores.push(
          `Financiamiento: ${this.texto(registro, ['descripcion', 'description'])}`,
        );
      } finally {
        await this.punto('RELEASE');
      }
    }
  }

  private async importarRecordatorios(
    registros: Registro[],
    resultado: ResultadoImportacion,
  ): Promise<void> {
    for (const registro of registros) {
      await this.punto('SAVEPOINT');
      try {
        const titulo =
          this.texto(registro, ['titulo', 'title', 'tematica', 'nota']).trim() || 'Recordatorio';
        const fechaHora = this.fechaHora(registro['fechaHora'] ?? registro['fecha_hora'] ?? registro['fecha']);
        const descripcion = this.texto(registro, ['descripcion', 'description', 'nota']);

        const duplicado = await this.db.consultar<Fila>(
          `SELECT id FROM recordatorio
           WHERE eliminado = 0 AND titulo = ? AND fecha_hora = ? LIMIT 1;`,
          [titulo, fechaHora],
        );
        if (duplicado[0]) {
          resultado.omitidos += 1;
          continue;
        }

        await this.recordatorios.crear({
          titulo,
          descripcion,
          fechaHora,
          tematica: this.texto(registro, ['tematica']),
        });
        resultado.importados += 1;
      } catch {
        await this.punto('ROLLBACK TO');
        resultado.errores.push(`Recordatorio: ${this.texto(registro, ['titulo', 'title'])}`);
      } finally {
        await this.punto('RELEASE');
      }
    }
  }

  /**
   * SAVEPOINT por registro dentro de la transacción de importarJson: un
   * registro que falla a mitad de varias sentencias se deshace entero con
   * ROLLBACK TO y el resto de la importación sigue (como antes, cuando cada
   * alta tenía su propia transacción).
   */
  private async punto(sentencia: 'SAVEPOINT' | 'ROLLBACK TO' | 'RELEASE'): Promise<void> {
    await this.db.ejecutar(`${sentencia} importar_registro;`);
  }

  private catalogosDesdePartidos(partidos: Registro[]): Catalogos {
    const canchas = new Map<string, Registro>();
    const camisetas = new Map<string, Registro>();
    const equipos = new Map<string, Registro>();
    const botines = new Map<string, Registro>();
    for (const partido of partidos) {
      const cancha = this.texto(partido, ['cancha', 'canchaNombre', 'cancha_nombre']).trim();
      if (cancha && !canchas.has(this.clave(cancha))) {
        canchas.set(this.clave(cancha), { nombre: cancha });
      }
      const camiseta = this.texto(partido, ['camiseta', 'camisetaNombre', 'camiseta_nombre']).trim();
      if (camiseta && !camisetas.has(this.clave(camiseta))) {
        camisetas.set(this.clave(camiseta), { nombre: camiseta });
      }
      const equipo = this.texto(partido, ['equipo', 'equipoNombre', 'equipo_nombre']).trim();
      if (equipo && !equipos.has(this.clave(equipo))) {
        equipos.set(this.clave(equipo), { nombre: equipo, tipo: 1, tipoFutbol: 5 });
      }
      const botin = this.texto(partido, ['botin', 'botinNombre', 'botin_nombre']).trim();
      if (botin && !botines.has(this.clave(botin))) {
        botines.set(this.clave(botin), { nombre: botin });
      }
    }
    return {
      canchas: [...canchas.values()],
      camisetas: [...camisetas.values()],
      equipos: [...equipos.values()],
      botines: [...botines.values()],
    };
  }

  private unir(previos: Registro[], nuevos: Registro[]): Registro[] {
    const mapa = new Map<string, Registro>();
    for (const registro of [...previos, ...nuevos]) {
      const nombre = this.texto(registro, ['nombre', 'name']).trim();
      if (nombre) {
        mapa.set(this.clave(nombre), registro);
      }
    }
    return [...mapa.values()];
  }

  private lista(datos: Registro, claves: string[]): Registro[] {
    for (const clave of claves) {
      const valor = datos[clave];
      if (Array.isArray(valor)) {
        return valor.filter((item): item is Registro => this.esRegistro(item));
      }
    }
    return [];
  }

  private resolverId(
    registro: Registro,
    clavesId: string[],
    clavesNombre: string[],
    mapa: Map<string, number>,
  ): number {
    const nombre = this.texto(registro, clavesNombre).trim();
    if (nombre) {
      return mapa.get(this.clave(nombre)) ?? 0;
    }
    return this.numero(registro, clavesId);
  }

  private esRegistro(valor: unknown): valor is Registro {
    return typeof valor === 'object' && valor !== null;
  }

  private texto(registro: Registro, claves: string[]): string {
    for (const clave of claves) {
      const valor = registro[clave];
      if (typeof valor === 'string') {
        return valor.trim();
      }
      if (typeof valor === 'number' && Number.isFinite(valor)) {
        return String(valor);
      }
    }
    return '';
  }

  private numero(registro: Registro, claves: string[]): number {
    for (const clave of claves) {
      const valor = registro[clave];
      if (typeof valor === 'number' && Number.isFinite(valor)) {
        return valor;
      }
      if (typeof valor === 'string' && valor.trim() !== '') {
        const convertido = Number(valor);
        if (Number.isFinite(convertido)) {
          return convertido;
        }
      }
    }
    return 0;
  }

  private numeroConDefecto(registro: Registro, claves: string[], defecto: number): number {
    for (const clave of claves) {
      const valor = registro[clave];
      if (valor !== undefined && valor !== null && valor !== '') {
        return this.numero(registro, [clave]);
      }
    }
    return defecto;
  }

  private numeroNulo(registro: Registro, claves: string[]): number | null {
    const valor = this.numero(registro, claves);
    return valor === 0 ? null : valor;
  }

  private numeroOpcional(registro: Registro, claves: string[]): number | null {
    for (const clave of claves) {
      const valor = registro[clave];
      if (valor === undefined || valor === null || valor === '') {
        continue;
      }
      const numero = this.numero(registro, [clave]);
      return Number.isFinite(numero) ? numero : null;
    }
    return null;
  }

  private booleano(registro: Registro, claves: string[], defecto = false): boolean {
    for (const clave of claves) {
      const valor = registro[clave];
      if (typeof valor === 'boolean') {
        return valor;
      }
      if (typeof valor === 'number') {
        return valor !== 0;
      }
      if (typeof valor === 'string') {
        const normalizado = this.normalizar(valor);
        if (['1', 'true', 'si', 'sí', 'yes'].includes(normalizado)) {
          return true;
        }
        if (['0', 'false', 'no'].includes(normalizado)) {
          return false;
        }
      }
    }
    return defecto;
  }

  private resultado(valor: unknown): ResultadoPartido {
    if (typeof valor === 'number') {
      return valor === 1 || valor === 2 || valor === 3
        ? (valor as ResultadoPartido)
        : 0;
    }
    if (typeof valor === 'string') {
      return RESULTADOS[this.normalizar(valor)] ?? 0;
    }
    return 0;
  }

  private clima(valor: unknown): number {
    if (typeof valor === 'number' && Number.isFinite(valor)) {
      return valor >= 1 && valor <= 6 ? valor : 0;
    }
    if (typeof valor === 'string') {
      const normalizado = this.normalizar(valor);
      if (normalizado in CLIMAS) {
        return CLIMAS[normalizado];
      }
      for (const [clave, codigo] of Object.entries(CLIMAS)) {
        if (normalizado.includes(clave)) {
          return codigo;
        }
      }
    }
    return 0;
  }

  private dia(valor: unknown): number {
    if (typeof valor === 'number' && Number.isFinite(valor)) {
      return Math.max(0, Math.min(6, Math.round(valor)));
    }
    if (typeof valor === 'string') {
      const normalizado = this.normalizar(valor);
      if (normalizado in DIAS) {
        return DIAS[normalizado];
      }
    }
    return 0;
  }

  private atajaste(valor: unknown): boolean {
    if (typeof valor === 'number') {
      return valor !== 2 && valor !== 0;
    }
    if (typeof valor === 'string') {
      return !['0', 'false', 'no'].includes(this.normalizar(valor));
    }
    return true;
  }

  private precioCentavos(registro: Registro): number {
    const centavos = this.numero(registro, ['precioCentavos', 'precio_centavos']);
    if (centavos > 0) {
      return Math.round(centavos);
    }
    return Math.round(this.numero(registro, ['precio']) * 100);
  }

  private montoCentavos(registro: Registro): number {
    const centavos = this.numero(registro, ['montoCentavos', 'monto_centavos']);
    if (centavos > 0) {
      return Math.round(centavos);
    }
    return Math.round(this.numero(registro, ['monto']) * 100);
  }

  private tipoPartido(valor: unknown): TipoPartido {
    const numero = typeof valor === 'number' ? valor : Number(valor);
    return numero === 2 || numero === 3 ? (numero as TipoPartido) : 1;
  }

  private formato(valor: number): 5 | 7 | 8 | 11 {
    if (valor === 5 || valor === 7 || valor === 8 || valor === 11) {
      return valor;
    }
    switch (valor) {
      case 1:
        return 7;
      case 2:
        return 8;
      case 3:
        return 11;
      default:
        return 5;
    }
  }

  private tipoFinanciamiento(valor: unknown): 1 | 2 {
    const numero = typeof valor === 'number' ? valor : Number(valor);
    return numero === 2 || numero === 0 ? 2 : 1;
  }

  private categoriaFinanciamiento(valor: unknown): number {
    const numero = typeof valor === 'number' ? valor : Number(valor);
    return numero >= 1 && numero <= 5 ? Math.round(numero) : 5;
  }

  private fechaHora(valor: unknown): string {
    const fecha = this.parsearFecha(valor);
    return fecha ? fecha.toISOString() : new Date().toISOString();
  }

  private fechaDia(valor: unknown): string {
    const fecha = this.parsearFecha(valor);
    if (!fecha) {
      return '';
    }
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  private parsearFecha(valor: unknown): Date | null {
    if (typeof valor !== 'string' || valor.trim() === '') {
      return null;
    }
    const texto = valor.trim();
    const argentina = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(texto);
    if (argentina) {
      const fecha = new Date(
        Number(argentina[3]),
        Number(argentina[2]) - 1,
        Number(argentina[1]),
        Number(argentina[4] ?? 0),
        Number(argentina[5] ?? 0),
      );
      return Number.isNaN(fecha.getTime()) ? null : fecha;
    }

    let normalizado = texto.replace(' ', 'T');
    if (/^\d{4}-\d{2}-\d{2}$/.test(normalizado)) {
      normalizado += 'T00:00:00';
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalizado)) {
      normalizado += ':00';
    }
    const fecha = new Date(normalizado);
    return Number.isNaN(fecha.getTime()) ? null : fecha;
  }

  private clave(valor: string): string {
    return this.normalizar(valor);
  }

  private normalizar(valor: string): string {
    return valor
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
}

