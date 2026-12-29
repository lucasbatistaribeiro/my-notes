import type { Platform } from './types'

declare global {
  interface Window {
    mynotes: Omit<Platform, 'assetUrl'>
  }
}

export const platform: Platform = {
  ...window.mynotes,
  assetUrl: (path, version) => `cofre://arquivo/${path.split('/').map(encodeURIComponent).join('/')}${version ? `?v=${version}` : ''}`
}

export type * from './types'
