import { bootstrapApplication } from '@angular/platform-browser';

import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { mensajeDeError, reportarErrorDeArranque } from './app/core/platform/boot';

bootstrapApplication(AppComponent, appConfig).catch((error: unknown) => {
  console.error('No se pudo iniciar MiFutbolMobile', error);
  reportarErrorDeArranque('No se pudo iniciar la aplicación.', mensajeDeError(error));
});
