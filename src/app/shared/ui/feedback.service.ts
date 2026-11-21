import { Injectable, inject } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';

/** id del ion-tab-bar en tabs.page.html. */
const ID_TAB_BAR = 'mf-tab-bar';

/**
 * Elemento sobre el que se apoya el toast para no tapar el footer de Guardar
 * ni el tab bar: el primer ion-footer visible y, si no hay, el tab bar.
 * Solo se pasan elementos visibles (offsetParent != null); sin ancla Ionic usa el borde inferior.
 */
function anclaDelToast(): HTMLElement | undefined {
  const candidatos = [
    ...Array.from(document.querySelectorAll<HTMLElement>('ion-footer')),
    document.getElementById(ID_TAB_BAR),
  ];
  return candidatos.find((elemento) => elemento?.offsetParent != null) ?? undefined;
}

@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private readonly alertas = inject(AlertController);
  private readonly toasts = inject(ToastController);

  async exito(mensaje: string): Promise<void> {
    const toast = await this.toasts.create({
      message: mensaje,
      duration: 2200,
      position: 'bottom',
      positionAnchor: anclaDelToast(),
      color: 'success',
    });
    await toast.present();
  }

  async error(mensaje: string): Promise<void> {
    const toast = await this.toasts.create({
      message: mensaje,
      duration: 3500,
      position: 'bottom',
      positionAnchor: anclaDelToast(),
      color: 'danger',
    });
    await toast.present();
  }

  async confirmar(
    titulo: string,
    mensaje: string,
    textoConfirmar = 'Aceptar',
  ): Promise<boolean> {
    const alerta = await this.alertas.create({
      header: titulo,
      message: mensaje,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: textoConfirmar, role: 'confirm' },
      ],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    return role === 'confirm';
  }

  async deshacer(mensaje: string, accion: () => Promise<void>): Promise<void> {
    const toast = await this.toasts.create({
      message: mensaje,
      duration: 5000,
      position: 'bottom',
      positionAnchor: anclaDelToast(),
      buttons: [
        {
          text: 'Deshacer',
          role: 'cancel',
          handler: () => {
            void accion();
          },
        },
      ],
    });
    await toast.present();
  }
}
