import type { Cabo } from './tipos';

// Cabos da mesma origem, material, isolação e arranjo são da mesma família; caixa e espaços nas pontas não contam.
export const familiaDoCabo = (c: Cabo) =>
  JSON.stringify([c.origem, c.material, c.isolacao, c.arranjo].map((t) => t.trim().toLowerCase()));
