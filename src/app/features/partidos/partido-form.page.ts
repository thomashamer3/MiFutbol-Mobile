import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonAccordion,
  IonAccordionGroup,
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonNote,
  IonRange,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';

import { BotinRepository } from '../../core/db/repositories/botin.repository';
import { CamisetaRepository } from '../../core/db/repositories/camiseta.repository';
import { CanchaRepository } from '../../core/db/repositories/cancha.repository';
import { EquipoRepository } from '../../core/db/repositories/equipo.repository';
import { DiagnosticsService } from '../../core/diagnostics/diagnostics.service';
import { PartidoRepository } from '../../core/db/repositories/partido.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { aCentavos } from '../../core/utils/dinero';
import {
  aInputFechaHora,
  calcularDiaPartido,
  desdeInputFechaHora,
  textoDiaPartido,
} from '../../core/utils/fechas';
import {
  diferenciaFirmada,
  resultadoDesdeMarcador,
  valorEnteroEscala,
} from '../../core/utils/partido';
import {
  ClimaPartido,
  WeatherService,
  descripcionClima,
} from '../../core/weather/weather.service';
import {
  Botin,
  Camiseta,
  Cancha,
  Equipo,
  EstadoPartido,
  NuevoPartido,
  ResultadoPartido,
  TipoPartido,
} from '../../shared/models/entidades';
import { FeedbackService } from '../../shared/ui/feedback.service';

// Faltan en TEXTOS (solo lectura en esta tarea): mover a TEXTOS.partidos.
@Component({
  selector: 'app-partido-form',
  templateUrl: 'partido-form.page.html',
  styleUrls: ['partido-form.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonFooter,
    IonButtons,
    IonBackButton,
    IonButton,
    IonInput,
    IonTextarea,
    IonSelect,
    IonRange,
    IonAccordion,
    IonAccordionGroup,
    IonItem,
    IonLabel,
    IonSelectOption,
    IonNote,
    IonSpinner,
    IonToggle,
    ReactiveFormsModule,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartidoFormPage implements OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly partidos = inject(PartidoRepository);
  private readonly canchasRepo = inject(CanchaRepository);
  private readonly camisetasRepo = inject(CamisetaRepository);
  private readonly botinesRepo = inject(BotinRepository);
  private readonly equiposRepo = inject(EquipoRepository);
  private readonly weather = inject(WeatherService);
  private readonly diagnostics = inject(DiagnosticsService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private inicializado = false;

  readonly id = input<string | undefined>('');
  readonly textos = TEXTOS;
  readonly canchas = signal<Cancha[]>([]);
  readonly camisetas = signal<Camiseta[]>([]);
  readonly botines = signal<Botin[]>([]);
  readonly equipos = signal<Equipo[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  /** Muestra los campos de arquero; si está apagado no se guardan datos de arquero. */
  readonly jugueArquero = signal(false);
  readonly tipoPartido = signal<TipoPartido>(1);
  readonly partidoId = signal<number | null>(null);
  readonly estadoOriginal = signal<EstadoPartido>('finalizado');
  readonly climaObtenido = signal<ClimaPartido | null>(null);
  readonly climaClave = signal<string | null>(null);
  readonly climaCargando = signal(false);
  readonly diaCalculado = signal(
    calcularDiaPartido(desdeInputFechaHora(aInputFechaHora(new Date().toISOString()))),
  );
  readonly diferenciaGol = signal(0);
  readonly resultadoCalculado = signal<ResultadoPartido>(0);
  readonly esEdicion = computed(() => (this.id()?.length ?? 0) > 0);
  /** URL a la que vuelven los formularios de cancha y camiseta (`?volver=`). */
  readonly urlVolver = computed(() =>
    this.esEdicion() ? `/tabs/partidos/${this.id()}/editar` : '/tabs/partidos/nuevo',
  );
  readonly faltanRequisitos = computed(
    () => this.canchas().length === 0 || this.camisetas().length === 0,
  );
  readonly mostrarRival = computed(() => this.tipoPartido() === 2);
  readonly mostrarGolesEquipoRival = computed(() => this.tipoPartido() === 2);
  readonly mostrarDiferenciaManual = computed(() => this.tipoPartido() === 1);
  readonly diaTexto = computed(() => textoDiaPartido(this.diaCalculado()));
  readonly resultadoTexto = computed(() => {
    const resultado = this.resultadoCalculado();
    if (resultado === 1) {
      return this.textos.partidos.victoria;
    }
    if (resultado === 2) {
      return this.textos.partidos.empate;
    }
    if (resultado === 3) {
      return this.textos.partidos.derrota;
    }
    return this.textos.partidos.sinResultado;
  });
  readonly diferenciaTexto = computed(() => {
    const diferencia = this.diferenciaGol();
    return diferencia > 0 ? `+${diferencia}` : String(diferencia);
  });
  readonly condicionClima = computed(() =>
    descripcionClima(this.climaObtenido()?.weatherCode ?? null),
  );
  readonly climas = [
    { valor: 1, texto: 'Despejado' },
    { valor: 2, texto: 'Nublado' },
    { valor: 3, texto: 'Lluvia' },
    { valor: 4, texto: 'Viento' },
    { valor: 5, texto: 'Frío' },
    { valor: 6, texto: 'Calor' },
  ] as const;

  private autosave?: ReturnType<typeof setInterval>;

  readonly form = this.fb.nonNullable.group({
    canchaId: [0, [Validators.min(1)]],
    camisetaId: [0, [Validators.min(1)]],
    botinId: [0],
    equipoId: [0],
    fechaHora: [aInputFechaHora(new Date().toISOString()), [Validators.required]],
    goles: [0, [Validators.min(0)]],
    asistencias: [0, [Validators.min(0)]],
    resultado: [0],
    tipoPartido: [1],
    rivalNombre: [''],
    golesEquipo: [0, [Validators.min(0)]],
    golesRival: [0, [Validators.min(0)]],
    diferenciaGol: [0, [Validators.min(0)]],
    precio: [0, [Validators.min(0)]],
    comentarioPersonal: [''],
    tags: [''],
    golesDetalle: [''],
    asistenciasDetalle: [''],
    rendimientoGeneral: [5, [Validators.min(1), Validators.max(10)]],
    cansancio: [5, [Validators.min(1), Validators.max(10)]],
    estadoAnimo: [5, [Validators.min(1), Validators.max(10)]],
    clima: [0],
    estadoCancha: [0],
    formatoPartido: [''],
    tarjeta: [1],
    golesEnContra: [0, [Validators.min(0)]],
    atajasteTodoElPartido: [true],
    loMejor: [''],
    queMejorar: [''],
  });

  constructor() {
    this.form.controls.golesEquipo.valueChanges.subscribe(() => this.actualizarMarcador());
    this.form.controls.golesRival.valueChanges.subscribe(() => this.actualizarMarcador());
    this.form.controls.diferenciaGol.valueChanges.subscribe(() => this.actualizarMarcador());
    this.form.controls.resultado.valueChanges.subscribe(() => this.actualizarMarcador());
    this.form.controls.fechaHora.valueChanges.subscribe((valor) => {
      this.diaCalculado.set(calcularDiaPartido(desdeInputFechaHora(valor)));
    });
    this.actualizarTipo(1);
    this.autosave = setInterval(() => {
      void this.autoguardar();
    }, 5000);
  }

  ionViewWillEnter(): void {
    // Al volver (p. ej. de crear una cancha) solo se recargan las listas: no se pisa lo editado.
    if (this.inicializado) {
      void this.recargarListas();
    } else {
      this.inicializado = true;
      void this.inicializar();
    }
  }

  ngOnDestroy(): void {
    if (this.autosave) {
      clearInterval(this.autosave);
    }
  }

  actualizarTipo(valor: string | number | undefined): void {
    const tipo: TipoPartido = valor === 2 || valor === 3 ? valor : 1;
    this.tipoPartido.set(tipo);

    const rival = this.form.controls.rivalNombre;
    rival.setValidators(tipo === 2 ? [Validators.required] : []);
    rival.updateValueAndValidity();

    const resultado = this.form.controls.resultado;
    resultado.setValidators(tipo === 1 ? [Validators.min(1)] : []);
    resultado.updateValueAndValidity();

    if (tipo === 2) {
      if (this.form.controls.golesEquipo.value < 0) {
        this.form.controls.golesEquipo.setValue(0);
      }
      if (this.form.controls.golesRival.value < 0) {
        this.form.controls.golesRival.setValue(0);
      }
    }

    this.actualizarMarcador();
  }

  cambiarArquero(activo: boolean): void {
    this.jugueArquero.set(activo);
    this.form.markAsDirty();
  }

  /** Selecciona el contenido al enfocar, para reemplazar el 0 inicial sin borrarlo a mano. */
  seleccionarTodo(evento: Event): void {
    void (evento.target as HTMLIonInputElement)
      .getInputElement()
      .then((elemento) => elemento.select());
  }

  async guardarFinal(): Promise<void> {
    await this.guardar('finalizado', false);
  }

  async guardarBorrador(): Promise<void> {
    await this.guardar('borrador', false);
  }

  private async cargarListas(): Promise<void> {
    const [canchas, camisetas, botines, equipos] = await Promise.all([
      this.canchasRepo.listar(),
      this.camisetasRepo.listar(),
      this.botinesRepo.listar(),
      this.equiposRepo.listar(),
    ]);
    this.canchas.set(canchas);
    this.camisetas.set(camisetas);
    this.botines.set(botines);
    this.equipos.set(equipos);
  }

  private async recargarListas(): Promise<void> {
    try {
      await this.cargarListas();
      // Si se acaba de crear la única cancha o camiseta, queda elegida.
      const { canchaId, camisetaId } = this.form.controls;
      if (canchaId.value === 0 && this.canchas().length === 1) {
        canchaId.setValue(this.canchas()[0].id);
      }
      if (camisetaId.value === 0 && this.camisetas().length === 1) {
        camisetaId.setValue(this.camisetas()[0].id);
      }
    } catch {
      await this.feedback.error(this.textos.partidos.errorCargar);
    }
  }

  private async inicializar(): Promise<void> {
    this.cargando.set(true);
    try {
      await this.cargarListas();

      if (this.esEdicion()) {
        await this.cargarPartido(Number(this.id() ?? 0));
      } else {
        const predeterminada = await this.camisetasRepo.obtenerPredeterminada();
        if (predeterminada) {
          this.form.controls.camisetaId.setValue(predeterminada.id);
        }
      }
    } catch {
      await this.feedback.error(this.textos.partidos.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  private async cargarPartido(id: number): Promise<void> {
    const partido = await this.partidos.obtener(id);
    if (!partido) {
      await this.feedback.error(this.textos.partidos.noEncontrado);
      await this.router.navigateByUrl('/tabs/partidos', { replaceUrl: true });
      return;
    }

    this.partidoId.set(partido.id);
    this.estadoOriginal.set(partido.estado);
    this.tipoPartido.set(partido.tipoPartido);
    this.form.patchValue({
      canchaId: partido.canchaId,
      camisetaId: partido.camisetaId,
      botinId: partido.botinId ?? 0,
      equipoId: partido.equipoId ?? 0,
      fechaHora: aInputFechaHora(partido.fechaHora),
      goles: partido.goles,
      asistencias: partido.asistencias,
      resultado: partido.resultado,
      tipoPartido: partido.tipoPartido,
      rivalNombre: partido.rivalNombre,
      golesEquipo: Math.max(0, partido.golesEquipo),
      golesRival: Math.max(0, partido.golesRival),
      diferenciaGol: Math.abs(partido.diferenciaGol),
      precio: partido.precioCentavos / 100,
      comentarioPersonal: partido.comentarioPersonal,
      tags: partido.tags,
      golesDetalle: partido.golesDetalle,
      asistenciasDetalle: partido.asistenciasDetalle,
      rendimientoGeneral: valorEnteroEscala(partido.rendimientoGeneral),
      cansancio: valorEnteroEscala(partido.cansancio),
      estadoAnimo: valorEnteroEscala(partido.estadoAnimo),
      clima: partido.clima,
      estadoCancha: partido.estadoCancha,
      formatoPartido: partido.formatoPartido,
      tarjeta: partido.tarjeta,
      golesEnContra: partido.golesEnContra,
      atajasteTodoElPartido: partido.atajasteTodoElPartido,
      loMejor: partido.loMejor,
      queMejorar: partido.queMejorar,
    });
    this.jugueArquero.set(partido.golesEnContra > 0 || partido.atajasteTodoElPartido);
    this.diaCalculado.set(
      partido.dia > 0 ? partido.dia : calcularDiaPartido(partido.fechaHora),
    );
    this.actualizarTipo(partido.tipoPartido);

    if (partido.climaJson || partido.weatherCode !== null) {
      this.climaObtenido.set({
        temperaturaC: partido.temperaturaC,
        precipMm: partido.precipMm,
        windKmh: partido.windKmh,
        weatherCode: partido.weatherCode,
        apparentTempC: partido.apparentTempC,
        climaJson: partido.climaJson,
        categoria: partido.clima,
      });
      this.climaClave.set(
        `${partido.canchaId}|${desdeInputFechaHora(aInputFechaHora(partido.fechaHora))}`,
      );
    }
  }

  private actualizarMarcador(): void {
    const tipo = this.tipoPartido();

    if (tipo === 1) {
      const resultado = Number(this.form.controls.resultado.value) as ResultadoPartido;
      const magnitud = Number(this.form.controls.diferenciaGol.value);
      const resultadoValido: ResultadoPartido =
        resultado === 1 || resultado === 2 || resultado === 3 ? resultado : 0;
      this.resultadoCalculado.set(resultadoValido);
      this.diferenciaGol.set(diferenciaFirmada(resultadoValido, magnitud));
      return;
    }

    if (tipo === 2) {
      const golesEquipo = Math.max(0, Number(this.form.controls.golesEquipo.value) || 0);
      const golesRival = Math.max(0, Number(this.form.controls.golesRival.value) || 0);
      const resultado = resultadoDesdeMarcador(golesEquipo, golesRival);
      this.resultadoCalculado.set(resultado);
      this.diferenciaGol.set(golesEquipo - golesRival);
      this.form.controls.resultado.setValue(resultado, { emitEvent: false });
      return;
    }

    this.resultadoCalculado.set(0);
    this.diferenciaGol.set(0);
    this.form.controls.resultado.setValue(0, { emitEvent: false });
  }

  private async autoguardar(): Promise<void> {
    if (this.guardando() || this.cargando()) {
      return;
    }
    // Sin cambios no hay nada que autoguardar: abrir el formulario no crea un borrador.
    if (!this.form.dirty) {
      return;
    }
    if (this.esEdicion() && this.estadoOriginal() !== 'borrador') {
      return;
    }
    if (!this.puedeGuardarBasico()) {
      return;
    }
    await this.guardar('borrador', true);
  }

  private puedeGuardarBasico(): boolean {
    return (
      Number(this.form.controls.canchaId.value) > 0 &&
      Number(this.form.controls.camisetaId.value) > 0
    );
  }

  private async guardar(estado: EstadoPartido, silencioso: boolean): Promise<void> {
    if (this.guardando()) {
      return;
    }

    if (!this.puedeGuardarBasico() || (estado === 'finalizado' && this.form.invalid)) {
      if (!silencioso) {
        await this.mostrarInvalidos();
      }
      return;
    }

    this.guardando.set(true);
    try {
      const valoresGuardados = JSON.stringify(this.form.getRawValue());
      const datos = await this.construirDatos(estado, silencioso);
      const id = this.partidoId();
      let partidoGuardadoId: number;

      if (id) {
        await this.partidos.actualizar(id, datos);
        partidoGuardadoId = id;
      } else {
        const creado = await this.partidos.crear(datos);
        this.partidoId.set(creado.id);
        partidoGuardadoId = creado.id;
      }

      this.diagnostics.marcar('save-partido');
      // Pristine solo si no se editó nada mientras se guardaba; así el guard de salida no pregunta.
      if (JSON.stringify(this.form.getRawValue()) === valoresGuardados) {
        this.form.markAsPristine();
      }

      if (estado === 'borrador') {
        if (!silencioso) {
          await this.feedback.exito(this.textos.partidos.borradorGuardado);
        }
        return;
      }

      await this.feedback.exito(this.textos.partidos.guardado);
      await this.router.navigate(['/tabs/partidos', partidoGuardadoId], {
        replaceUrl: true,
      });
    } catch {
      if (!silencioso) {
        await this.feedback.error(this.textos.partidos.errorGuardar);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  private async mostrarInvalidos(): Promise<void> {
    this.form.markAllAsTouched();
    this.host.nativeElement
      .querySelector('form .ng-invalid')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await this.feedback.error(this.textos.partidos.faltanCampos);
  }

  async obtenerClima(avisar = false): Promise<ClimaPartido | null> {
    const canchaId = Number(this.form.controls.canchaId.value);
    const fechaIso = desdeInputFechaHora(this.form.controls.fechaHora.value);
    const clave = `${canchaId}|${fechaIso}`;
    const actual = this.climaObtenido();
    if (this.climaClave() === clave && actual) {
      return actual;
    }

    const cancha = this.canchas().find((item) => item.id === canchaId);
    if (!cancha || cancha.latitud === null || cancha.longitud === null) {
      if (avisar) {
        await this.feedback.error(this.textos.partidos.climaSinUbicacion);
      }
      return null;
    }

    this.climaCargando.set(true);
    try {
      const clima = await this.weather.obtenerClima(
        cancha.latitud,
        cancha.longitud,
        fechaIso,
      );
      if (clima) {
        this.climaObtenido.set(clima);
        this.climaClave.set(clave);
      } else if (avisar) {
        await this.feedback.error(this.textos.partidos.climaError);
      }
      return clima;
    } finally {
      this.climaCargando.set(false);
    }
  }

  private async construirDatos(
    estado: EstadoPartido,
    silencioso: boolean,
  ): Promise<NuevoPartido> {
    const valores = this.form.getRawValue();
    const tipo = this.tipoPartido();
    const fechaHora = desdeInputFechaHora(valores.fechaHora);
    // El autoguardado no sale a la red: usa el clima ya obtenido si sigue vigente.
    const clima = silencioso
      ? this.climaClave() === `${Number(valores.canchaId)}|${fechaHora}`
        ? this.climaObtenido()
        : null
      : await this.obtenerClima(false);
    const arquero = this.jugueArquero();
    const climaPercibido = Number(valores.clima);
    const resultado = this.resultadoCalculado();
    const golesEquipo = tipo === 2 ? Math.max(0, Number(valores.golesEquipo) || 0) : -1;
    const golesRival = tipo === 2 ? Math.max(0, Number(valores.golesRival) || 0) : -1;
    const diferenciaGol =
      tipo === 1
        ? diferenciaFirmada(resultado, Number(valores.diferenciaGol))
        : tipo === 2
          ? golesEquipo - golesRival
          : 0;
    return {
      canchaId: Number(valores.canchaId),
      camisetaId: Number(valores.camisetaId),
      botinId: Number(valores.botinId) > 0 ? Number(valores.botinId) : null,
      equipoId: Number(valores.equipoId) > 0 ? Number(valores.equipoId) : null,
      fechaHora,
      goles: Number(valores.goles),
      asistencias: Number(valores.asistencias),
      resultado,
      tipoPartido: tipo,
      rivalNombre: this.mostrarRival() ? valores.rivalNombre.trim() : '',
      golesEquipo,
      golesRival,
      diferenciaGol,
      precioCentavos: aCentavos(valores.precio),
      comentarioPersonal: valores.comentarioPersonal.trim(),
      tags: valores.tags.trim(),
      golesDetalle: valores.golesDetalle.trim(),
      asistenciasDetalle: valores.asistenciasDetalle.trim(),
      rendimientoGeneral: Number(valores.rendimientoGeneral),
      cansancio: Number(valores.cansancio),
      estadoAnimo: Number(valores.estadoAnimo),
      clima: climaPercibido > 0 ? climaPercibido : (clima?.categoria ?? 0),
      dia: calcularDiaPartido(fechaHora),
      estadoCancha: Number(valores.estadoCancha),
      formatoPartido: valores.formatoPartido,
      tarjeta: Number(valores.tarjeta),
      golesEnContra: arquero ? Number(valores.golesEnContra) : 0,
      atajasteTodoElPartido: arquero && valores.atajasteTodoElPartido,
      temperaturaC: clima?.temperaturaC ?? null,
      precipMm: clima?.precipMm ?? null,
      windKmh: clima?.windKmh ?? null,
      weatherCode: clima?.weatherCode ?? null,
      apparentTempC: clima?.apparentTempC ?? null,
      climaJson: clima?.climaJson ?? '',
      loMejor: valores.loMejor.trim(),
      queMejorar: valores.queMejorar.trim(),
      estado,
    };
  }
}
