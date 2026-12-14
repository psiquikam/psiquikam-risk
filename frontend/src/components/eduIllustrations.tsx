/**
 * Ilustraciones vectoriales del bloque de interpretación educativa.
 *
 * Cada pestaña de la interpretación abre con una viñeta que acompaña el
 * texto: son SVG en línea (560×132) dibujados con la paleta de la
 * aplicación (azules de marca, verdes de «factor a favor», ámbar de
 * «atención» y rojo de alarma), sin texto incrustado ni recursos
 * externos. Se marcan aria-hidden porque su función es decorativa y de
 * acompañamiento visual: la información vive íntegramente en el texto de
 * cada pestaña. Los identificadores de los degradados se generan con
 * useId (sanitizado) para que varios bloques puedan coexistir en la
 * misma página sin colisiones de referencias.
 */

import { useId } from 'react';
import type { ReactNode } from 'react';

const BRAND = '#0f6296';
const BRAND_DEEP = '#0b4d7c';
const BRAND_RING = '#b9daf1';
const BRAND_TINT = '#e9f3fb';
const INK_SOFT = '#5f7389';
const LINE = '#d9e4ef';
const DOT = '#cfe2f0';
const OK = '#1d613d';
const OK_SOFT = '#5aa17a';
const OK_TINT = '#e8f6ee';
const AMBER = '#d8a13f';
const AMBER_DARK = '#6b4c16';
const AMBER_TINT = '#fdf6e6';
const DANGER = '#a83232';
const DANGER_TINT = '#fdeeee';

/** Corazón de la iconografía de la app (caja 24×24, mismo trazado que ui.tsx). */
const HEART_PATH = 'M12 20.2 4.9 13.2C3.4 11.7 2.8 10.3 2.8 9 2.8 6.4 4.9 4.3 7.4 4.3c1.5 0 3 .7 4.6 2.2 1.6-1.5 3.1-2.2 4.6-2.2 2.5 0 4.6 2.1 4.6 4.7 0 1.3-.6 2.7-2.1 4.2L12 20.2z';

function useBgId(): string {
  return `eduHero${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

function HeroCanvas({ bg, from, children }: { bg: string; from: string; children: ReactNode }) {
  return <svg viewBox="0 0 560 132" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={from} />
        <stop offset="1" stopColor="#ffffff" />
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="558" height="130" rx="14" fill={`url(#${bg})`} stroke={LINE} strokeWidth="1.5" />
    {children}
  </svg>;
}

/** Qué significa: multitud de perfiles + corazón con pulso (frecuencia esperada en un grupo). */
export function HeroMeaning() {
  const bg = useBgId();
  const highlighted = new Set([2, 7, 13, 22, 28, 35]);
  const dots: ReactNode[] = [];
  for (let index = 0; index < 40; index += 1) {
    dots.push(<circle
      key={index}
      cx={42 + (index % 10) * 16.4}
      cy={38 + Math.floor(index / 10) * 19}
      r={5.2}
      fill={highlighted.has(index) ? AMBER : DOT}
    />);
  }
  return <HeroCanvas bg={bg} from={BRAND_TINT}>
    {dots}
    <line x1="198" y1="66" x2="338" y2="66" stroke={BRAND_RING} strokeWidth="2.6" strokeDasharray="1.5 7" strokeLinecap="round" />
    <rect x="344" y="22" width="182" height="88" rx="18" fill="#ffffff" stroke={LINE} strokeWidth="1.8" />
    <g transform="translate(374 38) scale(2.2)">
      <path d={HEART_PATH} fill={BRAND_TINT} stroke={BRAND} strokeWidth="0.85" strokeLinejoin="round" />
    </g>
    <polyline points="368,64 404,64 414,50 426,78 436,58 444,64 506,64" fill="none" stroke={BRAND_DEEP} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </HeroCanvas>;
}

/** Tus factores: corazón central rodeado de burbujas de factores (presión, glucosa, alimentación, tabaco). */
export function HeroFactors() {
  const bg = useBgId();
  return <HeroCanvas bg={bg} from={BRAND_TINT}>
    <line x1="280" y1="66" x2="152" y2="44" stroke={BRAND_RING} strokeWidth="2.2" strokeDasharray="3 7" strokeLinecap="round" />
    <line x1="280" y1="66" x2="152" y2="90" stroke={BRAND_RING} strokeWidth="2.2" strokeDasharray="3 7" strokeLinecap="round" />
    <line x1="280" y1="66" x2="408" y2="44" stroke={BRAND_RING} strokeWidth="2.2" strokeDasharray="3 7" strokeLinecap="round" />
    <line x1="280" y1="66" x2="408" y2="90" stroke={BRAND_RING} strokeWidth="2.2" strokeDasharray="3 7" strokeLinecap="round" />
    <circle cx="216" cy="26" r="8" fill="#ffffff" stroke={LINE} strokeWidth="1.6" />
    <circle cx="216" cy="26" r="2.2" fill={BRAND_RING} />
    <circle cx="344" cy="26" r="8" fill="#ffffff" stroke={LINE} strokeWidth="1.6" />
    <circle cx="344" cy="26" r="2.2" fill={BRAND_RING} />
    <circle cx="216" cy="106" r="8" fill="#ffffff" stroke={LINE} strokeWidth="1.6" />
    <circle cx="216" cy="106" r="2.2" fill={BRAND_RING} />
    <circle cx="344" cy="106" r="8" fill="#ffffff" stroke={LINE} strokeWidth="1.6" />
    <circle cx="344" cy="106" r="2.2" fill={BRAND_RING} />
    <circle cx="280" cy="66" r="31" fill="#ffffff" stroke={BRAND_RING} strokeWidth="2.2" />
    <g transform="translate(264 50) scale(1.3)">
      <path d={HEART_PATH} fill={BRAND_TINT} stroke={BRAND} strokeWidth="1.5" strokeLinejoin="round" />
    </g>
    <circle cx="152" cy="44" r="17" fill="#ffffff" stroke={LINE} strokeWidth="1.8" />
    <g transform="translate(139.4 31.4) scale(1.05)" stroke={AMBER} strokeWidth="1.7" strokeLinecap="round" fill="none">
      <path d="M4.6 16.6a7.4 7.4 0 0 1 14.8 0" />
      <path d="M12 16.6l4.4-6.2" />
      <circle cx="12" cy="16.6" r="1.5" fill={AMBER} stroke="none" />
    </g>
    <circle cx="152" cy="90" r="17" fill="#ffffff" stroke={LINE} strokeWidth="1.8" />
    <g transform="translate(139.4 77.4) scale(1.05)">
      <path d="M12 4.6c3.4 3.9 5.7 6.9 5.7 9.5a5.7 5.7 0 1 1-11.4 0c0-2.6 2.3-5.6 5.7-9.5z" fill={BRAND_TINT} stroke={BRAND} strokeWidth="1.7" strokeLinejoin="round" />
    </g>
    <circle cx="408" cy="44" r="17" fill="#ffffff" stroke={LINE} strokeWidth="1.8" />
    <g transform="translate(395.4 31.4) scale(1.05)">
      <path d="M12 8.4c-2.7-2-6.6-.4-6.6 3.2 0 3.7 3 7.7 6.6 7.7s6.6-4 6.6-7.7c0-3.6-3.9-5.2-6.6-3.2z" fill={OK_TINT} stroke={OK_SOFT} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M12.5 8.2c-.1-1.9 1-3.1 2.9-3.3.1 1.9-1 3.1-2.9 3.3z" fill={OK_TINT} stroke={OK_SOFT} strokeWidth="1.5" strokeLinejoin="round" />
    </g>
    <circle cx="408" cy="90" r="17" fill="#ffffff" stroke={LINE} strokeWidth="1.8" />
    <g transform="translate(395.4 77.4) scale(1.05)" stroke={INK_SOFT} strokeWidth="1.7" strokeLinecap="round" fill="none">
      <rect x="4.6" y="13.2" width="14" height="4.6" rx="1.5" />
      <path d="M8.6 10.2c0-1.3 1.5-1.7 1.5-3" />
      <path d="M12.8 10.2c0-1.3 1.5-1.7 1.5-3" />
    </g>
    <path d="M402 100 423 86.5" stroke={DANGER} strokeWidth="2" strokeLinecap="round" />
  </HeroCanvas>;
}

/** Tu plan: escalera de pasos pequeños con rumbo al check (metas modestas y sostenibles). */
export function HeroPlan() {
  const bg = useBgId();
  return <HeroCanvas bg={bg} from={OK_TINT}>
    <line x1="100" y1="110" x2="364" y2="110" stroke="#bfe0cc" strokeWidth="2" strokeLinecap="round" />
    <rect x="140" y="94" width="68" height="14" rx="5" fill="#dcefe3" stroke="#bfe0cc" strokeWidth="1.4" />
    <rect x="214" y="78" width="68" height="30" rx="5" fill="#cbe7d8" stroke="#bfe0cc" strokeWidth="1.4" />
    <rect x="288" y="62" width="68" height="46" rx="5" fill="#b9dfc7" stroke="#bfe0cc" strokeWidth="1.4" />
    <path d="M118 106c44-1 82-12 112-30 28-17 60-27 146-36" fill="none" stroke={OK} strokeWidth="2.6" strokeDasharray="5 7" strokeLinecap="round" />
    <path d="M392 40l-11.5-4M392 40l-5 11" fill="none" stroke={OK} strokeWidth="2.6" strokeLinecap="round" />
    <circle cx="430" cy="38" r="17.5" fill={OK_TINT} stroke={OK_SOFT} strokeWidth="2.4" />
    <path d="m421.5 38.5 5.6 5.6L440 31.5" fill="none" stroke={OK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M478 69l1.7 5.3 5.3 1.7-5.3 1.7-1.7 5.3-1.7-5.3-5.3-1.7 5.3-1.7z" fill={OK_SOFT} />
    <path d="M112 36.4l1.3 4.3 4.3 1.3-4.3 1.3-1.3 4.3-1.3-4.3-4.3-1.3 4.3-1.3z" fill="#a8d4ba" />
  </HeroCanvas>;
}

/** Alimentación: plato de patrón mediterráneo (verduras, granos, pescado, fruta) con cubiertos y corazón. */
export function HeroNutrition() {
  const bg = useBgId();
  return <HeroCanvas bg={bg} from="#eef8f1">
    <g stroke="#a9bbc8" strokeWidth="2" strokeLinecap="round" fill="none">
      <path d="M175 42v15M180.5 40v17M186 40v17M191.5 42v15" />
      <path d="M175 57c0 7.5 2.4 11 8 11s8-3.5 8-11" />
      <path d="M183 68v34" />
    </g>
    <path d="M368 41c4.6 3.2 6.2 10 5 17h-10.2c-1.2-7 .6-13.8 5.2-17z" fill="#eef2f6" stroke="#a9bbc8" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M367.9 58v44" stroke="#a9bbc8" strokeWidth="2" strokeLinecap="round" />
    <circle cx="280" cy="66" r="53" fill="#ffffff" stroke={LINE} strokeWidth="2" />
    <path d="M280 66 280 22A44 44 0 0 1 324 66Z" fill={OK_TINT} />
    <path d="M280 66 324 66A44 44 0 0 1 280 110Z" fill={AMBER_TINT} />
    <path d="M280 66 280 110A44 44 0 0 1 236 66Z" fill={BRAND_TINT} />
    <path d="M280 66 236 66A44 44 0 0 1 280 22Z" fill={DANGER_TINT} />
    <path d="M236 66h88M280 22v88" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
    <path d="M298 36c7 1 10 5.5 8.6 12-7-1-10-5.5-8.6-12z" fill="#ffffff" stroke={OK_SOFT} strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M297 37c-1.5 4-4 7-7.5 9" fill="none" stroke={OK_SOFT} strokeWidth="1.6" strokeLinecap="round" />
    <g stroke={AMBER} strokeWidth="1.7" fill="none" strokeLinecap="round">
      <path d="M302 96c0-5 .2-9 .6-13" />
      <ellipse cx="297.5" cy="83" rx="2.6" ry="4.6" transform="rotate(-28 297.5 83)" fill={AMBER_TINT} />
      <ellipse cx="306.5" cy="83" rx="2.6" ry="4.6" transform="rotate(28 306.5 83)" fill={AMBER_TINT} />
      <ellipse cx="302" cy="76.5" rx="2.6" ry="4.6" fill={AMBER_TINT} />
    </g>
    <path d="M246 88c5.5-6.5 15-7.5 21-3.5l6.5-4.5v16l-6.5-4.5c-6 4-15.5 3-21-3.5z" fill="#ffffff" stroke={BRAND} strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="252" cy="86" r="1.4" fill={BRAND} />
    <g stroke="#c05252" strokeWidth="1.7" fill="#ffffff">
      <circle cx="253" cy="45" r="4" />
      <circle cx="261" cy="47" r="4" />
      <circle cx="256" cy="51" r="4" />
    </g>
    <path d="M257 40c1-2.5 3-3.6 5.6-3.4-.6 2.6-2.6 3.8-5.6 3.4z" fill="none" stroke={OK_SOFT} strokeWidth="1.6" strokeLinejoin="round" />
    <g transform="translate(416 44) scale(2.2)">
      <path d={HEART_PATH} fill={BRAND_TINT} stroke={BRAND} strokeWidth="0.85" strokeLinejoin="round" />
    </g>
    <polyline points="414,98 440,98 446,92 452,104 458,95 462,98 478,98" fill="none" stroke={BRAND_DEEP} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </HeroCanvas>;
}

/** Conceptos: escalera de intensidad preventiva (pirámide de categorías) y escudo de las guías. */
export function HeroConcepts() {
  const bg = useBgId();
  return <HeroCanvas bg={bg} from="#f7f9fb">
    <rect x="64" y="40" width="132" height="17" rx="8.5" fill={DANGER_TINT} stroke="#efc9c9" strokeWidth="1.5" />
    <rect x="64" y="67" width="166" height="17" rx="8.5" fill={AMBER_TINT} stroke="#ecd3a3" strokeWidth="1.5" />
    <rect x="64" y="94" width="200" height="17" rx="8.5" fill={OK_TINT} stroke="#c2e6d2" strokeWidth="1.5" />
    <circle cx="188" cy="48.5" r="3" fill={DANGER} />
    <circle cx="222" cy="75.5" r="3" fill={AMBER} />
    <circle cx="256" cy="102.5" r="3" fill={OK_SOFT} />
    <line x1="272" y1="76" x2="336" y2="76" stroke="#c9d8e2" strokeWidth="2" strokeDasharray="3 6" strokeLinecap="round" />
    <g transform="translate(344 30) scale(3.3)">
      <path d="M12 3.6 19 6v5.8c0 4.3-2.9 7.3-7 8.8-4.1-1.5-7-4.5-7-8.8V6l7-2.4z" fill={BRAND_TINT} stroke={BRAND} strokeWidth="0.75" strokeLinejoin="round" />
    </g>
    <g transform="translate(368 52) scale(1.15)">
      <path d={HEART_PATH} fill="#ffffff" stroke={BRAND_DEEP} strokeWidth="1.3" strokeLinejoin="round" />
    </g>
    <path d="M452 31.7l1.6 4.7 4.7 1.6-4.7 1.6-1.6 4.7-1.6-4.7-4.7-1.6 4.7-1.6z" fill={BRAND_RING} />
    <path d="M446 88.5l1.2 3.6 3.6 1.2-3.6 1.2-1.2 3.6-1.2-3.6-3.6-1.2 3.6-1.2z" fill={BRAND_RING} />
  </HeroCanvas>;
}

/** Señales de alarma: corazón lesionado, aviso y cruz de atención médica urgente. */
export function HeroCaution() {
  const bg = useBgId();
  return <HeroCanvas bg={bg} from={DANGER_TINT}>
    <g stroke={AMBER} strokeWidth="3" strokeLinecap="round">
      <path d="M280 8v10" />
      <path d="M318 36l7-7" />
      <path d="M352 76h10" />
      <path d="M242 36l-7-7" />
      <path d="M198 76h10" />
    </g>
    <path d="M280 24 344 118H216z" fill="#fffdf6" stroke={AMBER} strokeWidth="9" strokeLinejoin="round" />
    <path d="M280 54v26" stroke={AMBER_DARK} strokeWidth="6" strokeLinecap="round" />
    <circle cx="280" cy="96" r="3.8" fill={AMBER_DARK} />
    <g transform="translate(112 42) scale(2.5)">
      <path d={HEART_PATH} fill="#ffffff" stroke={DANGER} strokeWidth="0.85" strokeLinejoin="round" />
    </g>
    <polyline points="139,56 145,65 137,74 145,85" fill="none" stroke={DANGER} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="432" cy="72" r="21" fill="#ffffff" stroke={DANGER} strokeWidth="2.2" />
    <path d="M430 61v22M419 72h22" stroke={DANGER} strokeWidth="5.5" strokeLinecap="round" />
  </HeroCanvas>;
}
