import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

/**
 * Ejes, leyenda y grilla toman los tokens del tema activo (claro/oscuro).
 * Se llama al crear cada gráfico para reflejar un cambio de tema en caliente.
 */
export function aplicarColoresDelTema(): void {
  const estilos = getComputedStyle(document.documentElement);
  Chart.defaults.color = estilos.getPropertyValue('--mf-text-muted').trim() || '#5b6855';
  Chart.defaults.borderColor = estilos.getPropertyValue('--mf-border').trim() || '#dde6d7';
}

aplicarColoresDelTema();
