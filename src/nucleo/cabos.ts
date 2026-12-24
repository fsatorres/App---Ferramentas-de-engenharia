import type { Cabo } from './tipos';

// Cabos da mesma origem, material, isolação e arranjo são da mesma família; caixa e espaços nas pontas não contam.
export const familiaDoCabo = (c: Cabo) =>
  JSON.stringify([c.origem, c.material, c.isolacao, c.arranjo].map((t) => t.trim().toLowerCase()));

const VALORES = ['nome', 'origem', 'material', 'isolacao', 'arranjo', 'secao', 'r', 'tempRef', 'x', 'fonte'] as const;

// Diferença em qualquer dado do cabo; o id não conta.
export const cabosDiferem = (a: Cabo, b: Cabo) => VALORES.some((campo) => a[campo] !== b[campo]);
