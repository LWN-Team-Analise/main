/* o endereco do Atmosfera. EXPO_PUBLIC_SITE so existe na montagem de teste */
export const SITE = (process.env.EXPO_PUBLIC_SITE || 'https://atmosfera.lwnengenharia.com.br').replace(/\/+$/, '')
export const INICIO = `${SITE}/core/app`
export const VERSAO = '1.0.0'
