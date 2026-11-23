import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { NumeroPipe } from '../../shared/pipes/numero.pipe';
import { ResumenEstadisticas } from '../db/repositories/stats.repository';

@Injectable({ providedIn: 'root' })
export class SummaryService {
  generar(resumen: ResumenEstadisticas, nombre: string): string {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const contexto = canvas.getContext('2d');
    if (!contexto) {
      throw new Error('No se pudo generar la imagen.');
    }

    const degradado = contexto.createLinearGradient(0, 0, 1080, 1080);
    degradado.addColorStop(0, '#0b1b2b');
    degradado.addColorStop(1, '#123b5d');
    contexto.fillStyle = degradado;
    contexto.fillRect(0, 0, 1080, 1080);

    contexto.fillStyle = '#ffffff';
    contexto.font = '700 64px system-ui, sans-serif';
    contexto.fillText(nombre || 'Mi fútbol', 80, 140);
    contexto.fillStyle = '#8fd3ff';
    contexto.font = '500 34px system-ui, sans-serif';
    contexto.fillText('MiFutbolMobile · resumen personal', 80, 195);

    const tarjetas = [
      { etiqueta: 'Partidos', valor: String(resumen.partidos) },
      { etiqueta: 'Goles', valor: String(resumen.goles) },
      { etiqueta: 'Asistencias', valor: String(resumen.asistencias) },
      { etiqueta: 'Victorias', valor: `${resumen.porcentajeVictorias}%` },
      { etiqueta: 'Promedio (G+A)', valor: new NumeroPipe().transform(resumen.promedioGolesAsistencias) },
      { etiqueta: 'Mejor racha', valor: String(resumen.mejorRacha) },
    ];

    tarjetas.forEach((tarjeta, indice) => {
      const columna = indice % 3;
      const fila = Math.floor(indice / 3);
      const x = 80 + columna * 320;
      const y = 300 + fila * 260;
      contexto.fillStyle = 'rgba(255, 255, 255, 0.08)';
      contexto.beginPath();
      contexto.roundRect(x, y, 280, 200, 24);
      contexto.fill();
      contexto.fillStyle = '#ffffff';
      contexto.font = '700 72px system-ui, sans-serif';
      contexto.fillText(tarjeta.valor, x + 32, y + 110);
      contexto.fillStyle = '#b7c9d8';
      contexto.font = '500 28px system-ui, sans-serif';
      contexto.fillText(tarjeta.etiqueta, x + 32, y + 160);
    });

    contexto.fillStyle = '#8fd3ff';
    contexto.font = '500 26px system-ui, sans-serif';
    contexto.fillText('Registrado sin conexión con MiFutbolMobile', 80, 1000);

    return canvas.toDataURL('image/png');
  }

  async compartir(imagen: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      const base64 = imagen.split(',')[1] ?? '';
      const nombre = `mifutbol-resumen-${Date.now()}.png`;
      const ruta = `resumenes/${nombre}`;
      await Filesystem.writeFile({
        path: ruta,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      const { uri } = await Filesystem.getUri({
        path: ruta,
        directory: Directory.Cache,
      });
      await Share.share({
        title: 'Mi resumen de MiFutbolMobile',
        url: uri,
        dialogTitle: 'Compartir resumen',
      });
      return;
    }

    const enlace = document.createElement('a');
    enlace.href = imagen;
    enlace.download = 'mifutbol-resumen.png';
    enlace.click();
  }
}
