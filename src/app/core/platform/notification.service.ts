import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

import { Recordatorio } from '../../shared/models/entidades';

const UN_DIA_MS = 24 * 60 * 60 * 1000;
const DOS_HORAS_MS = 2 * 60 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class NotificationService {
  async programar(recordatorio: Recordatorio): Promise<string> {
    if (!Capacitor.isNativePlatform() || recordatorio.completado) {
      return '';
    }

    const fecha = new Date(recordatorio.fechaHora);
    if (Number.isNaN(fecha.getTime())) {
      return '';
    }

    const fechas = [fecha.getTime() - UN_DIA_MS, fecha.getTime() - DOS_HORAS_MS].filter(
      (momento) => momento > Date.now(),
    );
    if (fechas.length === 0) {
      return '';
    }

    try {
      const permisos = await LocalNotifications.checkPermissions();
      if (permisos.display !== 'granted') {
        await LocalNotifications.requestPermissions();
      }
      const notifications = fechas.map((momento, indice) => ({
        id: recordatorio.id * 10 + indice + 1,
        title: recordatorio.titulo,
        body: recordatorio.descripcion || 'Recordatorio de MiFutbolMobile',
        schedule: { at: new Date(momento) },
        extra: { recordatorioId: recordatorio.id },
      }));
      await LocalNotifications.schedule({ notifications });
      return JSON.stringify(notifications.map((notificacion) => notificacion.id));
    } catch {
      return '';
    }
  }

  async cancelar(recordatorio: Recordatorio): Promise<void> {
    if (!recordatorio.notificacionId || !Capacitor.isNativePlatform()) {
      return;
    }
    try {
      const ids = JSON.parse(recordatorio.notificacionId) as number[];
      await LocalNotifications.cancel({
        notifications: ids.map((id) => ({ id })),
      });
    } catch {
      return;
    }
  }
}
