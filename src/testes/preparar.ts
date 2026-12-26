import { configure } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// Com a suíte toda em paralelo, ou a máquina ocupada, carregar uma aba ou gerar o Word passa do 1 s que `findBy` e `waitFor`
// esperam por padrão. O que dá certo não espera mais por isso: só o que falha demora a dizer.
configure({ asyncUtilTimeout: 15_000 });
