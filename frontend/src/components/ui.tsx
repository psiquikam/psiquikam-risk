/**
 * Primitivas visuales compartidas de la interfaz.
 *
 * Icon: iconos vectoriales en línea (24×24, trazo 1.8) que heredan el color
 * del texto. Sin peticiones de red ni fuentes externas: la app no realiza
 * cargas de terceros.
 *
 * Collapsible: plegable accesible basado en <details> para reducir la
 * densidad visual de la página: el contenido permanece disponible pero
 * oculto hasta que el lector lo solicita.
 */

import type { ReactNode } from 'react';

const PATHS = {
  heart: <path d="M12 20.2 4.9 13.2C3.4 11.7 2.8 10.3 2.8 9 2.8 6.4 4.9 4.3 7.4 4.3c1.5 0 3 .7 4.6 2.2 1.6-1.5 3.1-2.2 4.6-2.2 2.5 0 4.6 2.1 4.6 4.7 0 1.3-.6 2.7-2.1 4.2L12 20.2z" />,
  pulse: <path d="M3 12.2h3.6L9 5.6l5.4 12.6 2.3-6h4.3" />,
  user: <><circle cx="12" cy="8.2" r="3.7" /><path d="M4.8 20.2c1-3.9 3.9-6 7.2-6s6.2 2.1 7.2 6" /></>,
  list: <><path d="M8.4 6.2h12M8.4 12h12M8.4 17.8h12" /><path d="M3.8 6.2h.02M3.8 12h.02M3.8 17.8h.02" /></>,
  file: <><path d="M7 3.4h6.6L18.4 8v12.6H7z" /><path d="M13.6 3.4V8h4.8" /><path d="M10.2 13h6M10.2 16.4h6" /></>,
  chart: <><path d="M4.4 4.6V19a.9.9 0 0 0 .9.9H20" /><path d="M8.6 15.6v-4M12.6 17.6V8.6M16.6 15.6v-6.4" /></>,
  history: <><circle cx="12" cy="12" r="8.4" /><path d="M12 7.4V12l3.4 2" /></>,
  shield: <path d="M12 3.6 19 6v5.8c0 4.3-2.9 7.3-7 8.8-4.1-1.5-7-4.5-7-8.8V6l7-2.4z" />,
  info: <><circle cx="12" cy="12" r="8.4" /><path d="M12 11v6.2M12 7.6h.02" /></>,
  warning: <><path d="M12 4.1 21 19.4H3z" /><path d="M12 10.2v4M12 17h.02" /></>,
  check: <path d="m4.8 12.6 5.4 5.4L19.4 7" />,
  chevron: <path d="m9 5.4 6.6 6.6L9 18.6" />,
  download: <><path d="M12 4.4v11.2" /><path d="m7.6 11.4 4.4 4.4 4.4-4.4" /><path d="M4.8 19.8h14.4" /></>,
  lock: <><path d="M7.4 10.8V8.2a4.6 4.6 0 0 1 9.2 0v2.6" /><rect x="5.6" y="10.8" width="12.8" height="9.6" rx="2.2" /></>,
  flask: <><path d="M9.6 3.6h4.8M10.8 3.6v5.2l-5 9.8a1.9 1.9 0 0 0 1.7 2.8h9a1.9 1.9 0 0 0 1.7-2.8l-5-9.8V3.6" /><path d="M8 15.6h8" /></>,
  trash: <><path d="M4.8 7h14.4M9.8 7V4.6h4.4V7" /><path d="M7.2 7l.8 13.2h8l.8-13.2" /><path d="M10.4 11v5.4M13.6 11v5.4" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: <><path d="M20 12a8 8 0 1 1-2.8-6.1" /><path d="M20 3.6V8h-4.4" /></>,
  sparkle: <><path d="M11 4.2 12.7 8.9 17.4 10.6 12.7 12.3 11 17 9.3 12.3 4.6 10.6 9.3 8.9z" /><path d="M18.4 15.8l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z" /></>,
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{PATHS[name]}</svg>;
}

export function Collapsible({
  summary, children, open = false, className = '',
}: { summary: ReactNode; children: ReactNode; open?: boolean; className?: string }) {
  return <details className={`collapsible${className ? ` ${className}` : ''}`} open={open || undefined}>
    <summary>{summary}<Icon name="chevron" size={15} className="chev" /></summary>
    <div className="collapsible-body">{children}</div>
  </details>;
}
