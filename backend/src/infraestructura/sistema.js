// Reloj y azar reales.
import { randomInt } from 'node:crypto';

export const relojSistema = { ahora: () => new Date() };

// Azar criptografico: los codigos de canje no tienen que ser adivinables.
export const azarSeguro = { siguiente: () => randomInt(0, 2 ** 47) / 2 ** 47 };
