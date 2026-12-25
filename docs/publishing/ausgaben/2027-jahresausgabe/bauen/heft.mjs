import { seite, voll } from './bausteine.mjs';
import { PORTRAETS, NEBENWERTE, portraet, nebenwert } from './portraets.mjs';
export const QUELLEN = { vu: { medium: 'Vision Universe, eigene Daten (Kurse, SEC-Pflichtmeldungen)', titel: 'Discover-Daten', datum: 'Schlusskurse 24.12.2026', url: '', status: 'geprueft' } };
export const SEITEN = [...Object.keys(PORTRAETS).map((t, i) => portraet(t, i)), seite('neben-1','Nebenwerte', NEBENWERTE.slice(0,3).map(nebenwert).join('')), seite('impressum','Impressum','<div>x</div>')];
