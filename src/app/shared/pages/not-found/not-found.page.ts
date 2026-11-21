import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';

import { TEXTOS } from '../../../core/i18n/textos';
import { marcarArranqueListo } from '../../../core/platform/boot';

@Component({
  selector: 'app-not-found',
  templateUrl: 'not-found.page.html',
  styleUrls: ['not-found.page.scss'],
  imports: [IonContent, IonButton, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundPage {
  readonly textos = TEXTOS;

  ionViewDidEnter(): void {
    marcarArranqueListo();
  }
}
