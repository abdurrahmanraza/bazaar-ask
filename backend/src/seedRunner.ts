import path from 'path';
import Module from 'module';

const backendNodeModules = path.resolve(__dirname, '../node_modules');
process.env.NODE_PATH = process.env.NODE_PATH
  ? `${backendNodeModules}${path.delimiter}${process.env.NODE_PATH}`
  : backendNodeModules;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Module as any)._initPaths();

require('../../data/generate');
