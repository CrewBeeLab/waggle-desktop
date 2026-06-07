import type { WaggleDesktopAPI } from './shared/desktop-api';

declare global {
  interface Window {
    waggleDesktop?: WaggleDesktopAPI;
  }
}

export {};
