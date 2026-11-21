import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonBadge,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  calendarOutline,
  cloudUploadOutline,
  locationOutline,
  medkitOutline,
  notificationsOutline,
  peopleOutline,
  podiumOutline,
  ribbonOutline,
  settingsOutline,
  shareSocialOutline,
  trashOutline,
  walletOutline,
} from 'ionicons/icons';

import { TEXTOS } from '../../core/i18n/textos';
import { SyncService } from '../../core/sync/sync.service';

@Component({
  selector: 'app-mas',
  templateUrl: 'mas.page.html',
  styleUrls: ['mas.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonIcon,
    IonBadge,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MasPage {
  private readonly sync = inject(SyncService);

  readonly textos = TEXTOS;
  readonly pendientesSync = computed(() => this.sync.pendientes() + this.sync.conflictos());

  constructor() {
    addIcons({
      calendarOutline,
      cloudUploadOutline,
      locationOutline,
      medkitOutline,
      notificationsOutline,
      peopleOutline,
      podiumOutline,
      ribbonOutline,
      settingsOutline,
      shareSocialOutline,
      trashOutline,
      walletOutline,
    });
  }

  ionViewWillEnter(): void {
    void this.sync.actualizarEstado().catch(() => undefined);
  }
}
