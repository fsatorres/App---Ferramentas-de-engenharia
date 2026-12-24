import Dexie, { type Table } from 'dexie';
import type { Cabo } from '../nucleo/tipos';
import type { Estudo } from './tipos';

export const banco = new Dexie('ferramentas-eng') as Dexie & {
  cabos: Table<Cabo, string>;
  estudos: Table<Estudo, string>;
  config: Table<{ chave: string; valor: unknown }, string>;
};

banco.version(1).stores({
  cabos: 'id',
  estudos: 'id',
  config: 'chave',
});
