const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

/* As regras das obras (o que abre, quem marca, qual etapa) sao as MESMAS do
   site: o app importa de core/src/domain, em vez de ter uma copia que
   envelheceria. */
const config = getDefaultConfig(__dirname)
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../core/src')]
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')]
module.exports = config
