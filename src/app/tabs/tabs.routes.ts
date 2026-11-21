import { Routes } from '@angular/router';

import { onboardingGuard } from '../core/auth/onboarding.guard';
import { lockGuard } from '../core/auth/lock.guard';
import { cambiosSinGuardarGuard } from '../shared/guards/cambios-sin-guardar.guard';

export const routes: Routes = [
  {
    path: '',
    canActivate: [onboardingGuard, lockGuard],
    loadComponent: () => import('./tabs.page').then((m) => m.TabsPage),
    children: [
      {
        path: 'inicio',
        title: 'Inicio',
        loadComponent: () => import('../features/inicio/inicio.page').then((m) => m.InicioPage),
      },
      {
        path: 'partidos',
        title: 'Partidos',
        loadComponent: () =>
          import('../features/partidos/partidos.page').then((m) => m.PartidosPage),
      },
      {
        path: 'partidos/nuevo',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Nuevo partido',
        loadComponent: () =>
          import('../features/partidos/partido-form.page').then((m) => m.PartidoFormPage),
      },
      {
        path: 'partidos/:id/editar',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Editar partido',
        loadComponent: () =>
          import('../features/partidos/partido-form.page').then((m) => m.PartidoFormPage),
      },
      {
        path: 'partidos/:id',
        title: 'Detalle del partido',
        loadComponent: () =>
          import('../features/partidos/partido-detalle.page').then((m) => m.PartidoDetallePage),
      },
      {
        path: 'armario',
        pathMatch: 'full',
        redirectTo: 'armario/camisetas',
      },
      {
        path: 'armario/botines',
        title: 'Botines',
        loadComponent: () =>
          import('../features/armario/botines/botines.page').then((m) => m.BotinesPage),
      },
      {
        path: 'armario/botines/nuevo',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Nuevo botín',
        loadComponent: () =>
          import('../features/armario/botines/botin-form.page').then((m) => m.BotinFormPage),
      },
      {
        path: 'armario/botines/:id/editar',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Editar botín',
        loadComponent: () =>
          import('../features/armario/botines/botin-form.page').then((m) => m.BotinFormPage),
      },
      {
        path: 'armario/camisetas',
        title: 'Camisetas',
        loadComponent: () =>
          import('../features/armario/camisetas/camisetas.page').then((m) => m.CamisetasPage),
      },
      {
        path: 'armario/camisetas/nueva',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Nueva camiseta',
        loadComponent: () =>
          import('../features/armario/camisetas/camiseta-form.page').then(
            (m) => m.CamisetaFormPage,
          ),
      },
      {
        path: 'armario/camisetas/:id/editar',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Editar camiseta',
        loadComponent: () =>
          import('../features/armario/camisetas/camiseta-form.page').then(
            (m) => m.CamisetaFormPage,
          ),
      },
      {
        path: 'armario/camisetas/:id',
        title: 'Detalle de camiseta',
        loadComponent: () =>
          import('../features/armario/camisetas/camiseta-detalle.page').then(
            (m) => m.CamisetaDetallePage,
          ),
      },
      {
        path: 'estadisticas',
        title: 'Estadísticas',
        loadComponent: () =>
          import('../features/estadisticas/estadisticas.page').then(
            (m) => m.EstadisticasPage,
          ),
      },
      {
        path: 'mas',
        title: 'Más',
        loadComponent: () => import('../features/mas/mas.page').then((m) => m.MasPage),
      },
      {
        path: 'mas/canchas',
        title: 'Canchas',
        loadComponent: () =>
          import('../features/canchas/canchas.page').then((m) => m.CanchasPage),
      },
      {
        path: 'mas/canchas/nueva',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Nueva cancha',
        loadComponent: () =>
          import('../features/canchas/cancha-form.page').then((m) => m.CanchaFormPage),
      },
      {
        path: 'mas/canchas/:id/editar',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Editar cancha',
        loadComponent: () =>
          import('../features/canchas/cancha-form.page').then((m) => m.CanchaFormPage),
      },
      {
        path: 'mas/canchas/:id',
        title: 'Detalle de cancha',
        loadComponent: () =>
          import('../features/canchas/cancha-detalle.page').then((m) => m.CanchaDetallePage),
      },
      {
        path: 'mas/equipos',
        title: 'Equipos',
        loadComponent: () =>
          import('../features/equipos/equipos.page').then((m) => m.EquiposPage),
      },
      {
        path: 'mas/equipos/nuevo',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Nuevo equipo',
        loadComponent: () =>
          import('../features/equipos/equipo-form.page').then((m) => m.EquipoFormPage),
      },
      {
        path: 'mas/equipos/:id/editar',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Editar equipo',
        loadComponent: () =>
          import('../features/equipos/equipo-form.page').then((m) => m.EquipoFormPage),
      },
      {
        path: 'mas/equipos/:id',
        title: 'Detalle de equipo',
        loadComponent: () =>
          import('../features/equipos/equipo-detalle.page').then((m) => m.EquipoDetallePage),
      },
      {
        path: 'mas/lesiones',
        title: 'Lesiones',
        loadComponent: () =>
          import('../features/lesiones/lesiones.page').then((m) => m.LesionesPage),
      },
      {
        path: 'mas/lesiones/nueva',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Nueva lesión',
        loadComponent: () =>
          import('../features/lesiones/lesion-form.page').then((m) => m.LesionFormPage),
      },
      {
        path: 'mas/lesiones/:id/editar',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Editar lesión',
        loadComponent: () =>
          import('../features/lesiones/lesion-form.page').then((m) => m.LesionFormPage),
      },
      {
        path: 'mas/finanzas',
        title: 'Finanzas',
        loadComponent: () =>
          import('../features/finanzas/finanzas.page').then((m) => m.FinanzasPage),
      },
      {
        path: 'mas/finanzas/nueva',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Nuevo movimiento',
        loadComponent: () =>
          import('../features/finanzas/finanza-form.page').then((m) => m.FinanzaFormPage),
      },
      {
        path: 'mas/finanzas/:id/editar',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Editar movimiento',
        loadComponent: () =>
          import('../features/finanzas/finanza-form.page').then((m) => m.FinanzaFormPage),
      },
      {
        path: 'mas/recordatorios',
        title: 'Recordatorios',
        loadComponent: () =>
          import('../features/recordatorios/recordatorios.page').then(
            (m) => m.RecordatoriosPage,
          ),
      },
      {
        path: 'mas/recordatorios/nuevo',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Nuevo recordatorio',
        loadComponent: () =>
          import('../features/recordatorios/recordatorio-form.page').then(
            (m) => m.RecordatorioFormPage,
          ),
      },
      {
        path: 'mas/recordatorios/:id/editar',
        canDeactivate: [cambiosSinGuardarGuard],
        title: 'Editar recordatorio',
        loadComponent: () =>
          import('../features/recordatorios/recordatorio-form.page').then(
            (m) => m.RecordatorioFormPage,
          ),
      },
      {
        path: 'mas/logros',
        title: 'Logros',
        loadComponent: () =>
          import('../features/logros/logros.page').then((m) => m.LogrosPage),
      },
      {
        path: 'mas/carrera',
        title: 'Carrera',
        loadComponent: () =>
          import('../features/carrera/carrera.page').then((m) => m.CarreraPage),
      },
      {
        path: 'mas/resumen',
        title: 'Resumen',
        loadComponent: () =>
          import('../features/resumen/resumen.page').then((m) => m.ResumenPage),
      },
      {
        path: 'mas/calendario',
        title: 'Calendario',
        loadComponent: () =>
          import('../features/calendario/calendario.page').then((m) => m.CalendarioPage),
      },
      {
        path: 'mas/sincronizacion',
        title: 'Sincronización',
        loadComponent: () =>
          import('../features/sincronizacion/sincronizacion.page').then(
            (m) => m.SincronizacionPage,
          ),
      },
      {
        path: 'mas/ajustes',
        title: 'Ajustes',
        loadComponent: () =>
          import('../features/ajustes/ajustes.page').then((m) => m.AjustesPage),
      },
      {
        path: 'mas/papelera',
        title: 'Papelera',
        loadComponent: () =>
          import('../features/papelera/papelera.page').then((m) => m.PapeleraPage),
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'inicio',
      },
    ],
  },
];
