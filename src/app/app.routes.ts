import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'tabs/inicio',
  },
  {
    path: 'onboarding',
    title: 'Bienvenido',
    loadComponent: () =>
      import('./features/onboarding/onboarding.page').then((m) => m.OnboardingPage),
  },
  {
    path: 'lock',
    title: 'Desbloqueo',
    loadComponent: () => import('./features/lock/lock.page').then((m) => m.LockPage),
  },
  {
    path: 'tabs',
    loadChildren: () => import('./tabs/tabs.routes').then((m) => m.routes),
  },
  {
    path: '**',
    title: 'Página no encontrada',
    loadComponent: () =>
      import('./shared/pages/not-found/not-found.page').then((m) => m.NotFoundPage),
  },
];
