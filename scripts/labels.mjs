// Crea le etichette che i moduli e il controllo automatico usano (i moduli ignorano le etichette che non esistono).
import { gh } from './github.mjs';

const LABELS = {
  proposta: '0a5fe0', candidatura: 'ffb800', creator: '0b1d48', 'in-evidenza': 'ffb800',
  'da-correggere': 'd93f0b', 'oltre-il-limite': 'b60205', doppione: 'cccccc', 'non-disponibile': 'cccccc', nascosto: '000000',
};
const have = new Set((await gh('/labels?per_page=100')).map(l => l.name));
for (const [name, color] of Object.entries(LABELS)) if (!have.has(name)) await gh('/labels', { method: 'POST', body: { name, color } });
