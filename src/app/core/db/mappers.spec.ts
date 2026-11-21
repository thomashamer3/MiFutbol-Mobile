import { describe, expect, it } from 'vitest';

import { mapCamiseta, mapCancha, mapEquipo, mapPartido } from './mappers';

describe('mappers', () => {
  it('convierte una fila de cancha a un modelo tipado', () => {
    const cancha = mapCancha({
      id: 3,
      uuid: 'c-3',
      nombre: 'El Potrero',
      localidad: 'Lanús',
      latitud: null,
      longitud: -58.4,
      tiene_iluminacion: 1,
      tiene_duchas: 0,
      activa: 1,
      eliminado: 0,
      horario_apertura_min: 480,
      cantidad_canchas: 2,
      creado_en: '2026-10-20T00:00:00.000Z',
      actualizado_en: '2026-10-20T00:00:00.000Z',
    });

    expect(cancha.nombre).toBe('El Potrero');
    expect(cancha.tieneIluminacion).toBe(true);
    expect(cancha.tieneDuchas).toBe(false);
    expect(cancha.latitud).toBeNull();
    expect(cancha.longitud).toBe(-58.4);
    expect(cancha.activa).toBe(true);
    expect(cancha.cantidadCanchas).toBe(2);
  });

  it('convierte una fila de camiseta y sus banderas', () => {
    const camiseta = mapCamiseta({
      id: 1,
      uuid: 'k-1',
      nombre: 'Titular',
      predeterminada: 1,
      sorteada: 0,
      activa: 1,
      eliminado: 0,
      costo_centavos: 1500000,
    });

    expect(camiseta.predeterminada).toBe(true);
    expect(camiseta.sorteada).toBe(false);
    expect(camiseta.costoCentavos).toBe(1500000);
  });

  it('normaliza el formato y tipo de equipo', () => {
    const equipo = mapEquipo({ id: 1, nombre: 'Los Pibes', tipo: 2, tipo_futbol: 8 });
    expect(equipo.tipo).toBe(2);
    expect(equipo.tipoFutbol).toBe(8);

    const invalido = mapEquipo({ id: 2, nombre: 'Otro', tipo: 9, tipo_futbol: 6 });
    expect(invalido.tipo).toBe(1);
    expect(invalido.tipoFutbol).toBe(5);
  });

  it('mapea resultado, estado y origen del partido', () => {
    const partido = mapPartido({
      id: 10,
      uuid: 'p-10',
      cancha_id: 1,
      camiseta_id: 2,
      fecha_hora: '2026-10-20T00:00:00.000Z',
      goles: 2,
      asistencias: 1,
      resultado: 3,
      tipo_partido: 2,
      estado: 'borrador',
      origen: 'sync',
      favorito: 1,
      atajaste_todo_el_partido: 0,
      eliminado: 0,
    });

    expect(partido.resultado).toBe(3);
    expect(partido.tipoPartido).toBe(2);
    expect(partido.estado).toBe('borrador');
    expect(partido.origen).toBe('sync');
    expect(partido.favorito).toBe(true);
    expect(partido.atajasteTodoElPartido).toBe(false);
    expect(partido.golesEquipo).toBe(-1);
  });

  it('usa valores por defecto ante datos invalidos', () => {
    const partido = mapPartido({
      id: 11,
      cancha_id: 1,
      camiseta_id: 1,
      resultado: 99,
      tipo_partido: 99,
      estado: 'otro',
      origen: 'otro',
    });

    expect(partido.resultado).toBe(0);
    expect(partido.tipoPartido).toBe(1);
    expect(partido.estado).toBe('finalizado');
    expect(partido.origen).toBe('local');
  });
});
