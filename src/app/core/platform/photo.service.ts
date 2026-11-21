import { Injectable, inject } from '@angular/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

import { EntidadFoto, Foto } from '../../shared/models/entidades';
import { nuevoUuid } from '../utils/ids';
import { FotoRepository } from '../db/repositories/foto.repository';

const CALIDAD_CAMARA = 90;
const CALIDAD_ORIGINAL = 75;
const CALIDAD_THUMB = 70;
const LADO_ORIGINAL = 1600;
const LADO_THUMB = 320;
const PESO_OBJETIVO_ORIGINAL = 600 * 1024;
const CALIDAD_MINIMA = 0.5;

export interface FotoTemporal {
  uuid: string;
  base64: string;
  ancho: number;
  alto: number;
  bytes: number;
}

interface ImagenOptimizada {
  base64: string;
  ancho: number;
  alto: number;
  bytes: number;
}

@Injectable({ providedIn: 'root' })
export class PhotoService {
  private readonly fotos = inject(FotoRepository);

  async listar(entidadTipo: EntidadFoto, entidadId: number): Promise<Foto[]> {
    return this.fotos.listar(entidadTipo, entidadId);
  }

  async agregar(entidadTipo: EntidadFoto, entidadId: number): Promise<Foto> {
    const foto = await Camera.getPhoto({
      quality: CALIDAD_CAMARA,
      width: LADO_ORIGINAL,
      correctOrientation: true,
      allowEditing: false,
      saveToGallery: false,
      resultType: CameraResultType.Base64,
      source: CameraSource.Prompt,
      promptLabelHeader: 'Agregar foto',
      promptLabelPhoto: 'Elegir de la galería',
      promptLabelPicture: 'Tomar una foto',
      promptLabelCancel: 'Cancelar',
    });

    if (!foto.base64String) {
      throw new Error('No se pudo leer la imagen.');
    }

    const uuid = nuevoUuid();
    const carpeta = this.carpeta(entidadTipo);
    const ruta = `${carpeta}/${uuid}/original-${uuid}.jpg`;
    const thumbRuta = `${carpeta}/${uuid}/thumb-${uuid}.jpg`;
    const formato = foto.format === 'png' ? 'image/png' : 'image/jpeg';
    const imagen = await this.cargarImagen(foto.base64String, formato);
    const original = this.generarJpeg(
      imagen,
      LADO_ORIGINAL,
      CALIDAD_ORIGINAL,
      PESO_OBJETIVO_ORIGINAL,
    );
    const thumb = this.generarJpeg(imagen, LADO_THUMB, CALIDAD_THUMB);

    await Filesystem.writeFile({
      path: ruta,
      data: original.base64,
      directory: Directory.Data,
      recursive: true,
    });
    await Filesystem.writeFile({
      path: thumbRuta,
      data: thumb.base64,
      directory: Directory.Data,
      recursive: true,
    });

    return this.fotos.crear({
      uuid,
      entidadTipo,
      entidadId,
      ruta,
      thumbRuta,
      ancho: original.ancho,
      alto: original.alto,
      bytes: original.bytes,
    });
  }

  async eliminar(foto: Foto): Promise<void> {
    await Filesystem.deleteFile({ path: foto.ruta, directory: Directory.Data }).catch(
      () => undefined,
    );
    await Filesystem.deleteFile({ path: foto.thumbRuta, directory: Directory.Data }).catch(
      () => undefined,
    );
    await this.fotos.eliminar(foto.id);
  }

  async urlVisible(foto: Foto): Promise<string> {
    return this.urlParaRuta(foto.thumbRuta);
  }

  async urlOriginal(foto: Foto): Promise<string> {
    return this.urlParaRuta(foto.ruta);
  }

  async urlParaRuta(ruta: string): Promise<string> {
    if (Capacitor.getPlatform() === 'web') {
      const { data } = await Filesystem.readFile({
        path: ruta,
        directory: Directory.Data,
      });
      if (data instanceof Blob) {
        // Data URL y no createObjectURL: nadie revocaría esas URLs y se acumularían en memoria.
        return this.blobADataUrl(data);
      }
      return `data:image/jpeg;base64,${data}`;
    }

    const { uri } = await Filesystem.getUri({
      path: ruta,
      directory: Directory.Data,
    });
    return Capacitor.convertFileSrc(uri);
  }

  private carpeta(entidad: EntidadFoto): string {
    const plural: Record<EntidadFoto, string> = {
      partido: 'partidos',
      camiseta: 'camisetas',
      cancha: 'canchas',
      equipo: 'equipos',
      botin: 'botines',
      lesion: 'lesiones',
    };
    return `fotos/${plural[entidad]}`;
  }

  private estimarBytes(base64: string): number {
    return Math.round((base64.length * 3) / 4);
  }

  private generarJpeg(
    imagen: HTMLImageElement,
    ladoMaximo: number,
    calidadInicial: number,
    pesoMaximo = 0,
  ): ImagenOptimizada {
    let escala = Math.min(1, ladoMaximo / Math.max(imagen.width, imagen.height));
    // Las constantes van de 0 a 100 (como la cámara); toDataURL espera 0..1 y
    // con un valor mayor ignora la calidad pedida.
    let calidad = calidadInicial / 100;
    let ultima: ImagenOptimizada = { base64: '', ancho: 0, alto: 0, bytes: 0 };
    const canvas = document.createElement('canvas');
    const contexto = canvas.getContext('2d');
    if (!contexto) {
      throw new Error('No se pudo procesar la imagen.');
    }

    for (let intento = 0; intento < 8; intento += 1) {
      const ancho = Math.max(1, Math.round(imagen.width * escala));
      const alto = Math.max(1, Math.round(imagen.height * escala));
      // Cambiar el tamaño limpia el lienzo y reinicia el estado del contexto.
      canvas.width = ancho;
      canvas.height = alto;
      contexto.fillStyle = '#ffffff';
      contexto.fillRect(0, 0, ancho, alto);
      contexto.imageSmoothingEnabled = true;
      contexto.imageSmoothingQuality = 'high';
      contexto.drawImage(imagen, 0, 0, ancho, alto);

      const dataUrl = canvas.toDataURL('image/jpeg', calidad);
      const base64 = dataUrl.split(',')[1] ?? '';
      const bytes = this.estimarBytes(base64);
      ultima = { base64, ancho, alto, bytes };

      if (!pesoMaximo || bytes <= pesoMaximo) {
        break;
      }

      if (calidad > CALIDAD_MINIMA) {
        calidad = Math.max(CALIDAD_MINIMA, calidad - 0.08);
      } else {
        escala *= 0.85;
      }

      if (ancho <= 320 && alto <= 320) {
        break;
      }
    }

    return ultima;
  }

  private blobADataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const lector = new FileReader();
      lector.onload = () => resolve(String(lector.result));
      lector.onerror = () => reject(lector.error ?? new Error('No se pudo leer la imagen.'));
      lector.readAsDataURL(blob);
    });
  }

  private cargarImagen(base64: string, formato: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const imagen = new Image();
      imagen.onload = () => resolve(imagen);
      imagen.onerror = () => reject(new Error('La imagen no es válida.'));
      imagen.src = `data:${formato};base64,${base64}`;
    });
  }
}
