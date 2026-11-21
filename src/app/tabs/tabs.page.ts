import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  footballOutline,
  homeOutline,
  menuOutline,
  shirtOutline,
  statsChartOutline,
} from 'ionicons/icons';

import { TEXTOS } from '../core/i18n/textos';
import { marcarArranqueListo } from '../core/platform/boot';
import { SyncService } from '../core/sync/sync.service';

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabsPage {
  private readonly sync = inject(SyncService);

  readonly textos = TEXTOS;
  readonly pendientesSync = computed(() => this.sync.pendientes() + this.sync.conflictos());

  constructor() {
    addIcons({
      homeOutline,
      footballOutline,
      shirtOutline,
      statsChartOutline,
      menuOutline,
    });
  }

  ionViewWillEnter(): void {
    void this.sync.actualizarEstado().catch(() => undefined);
  }

  ionViewDidEnter(): void {
    marcarArranqueListo();
  }
}
