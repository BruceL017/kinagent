/** Theme system - dark/light mode support */
export interface Theme {
  primary: string;
  secondary: string;
  success: string;
  error: string;
  warning: string;
  info: string;
  text: string;
  dimText: string;
  border: string;
  background: string;
}

export const DARK_THEME: Theme = {
  primary: 'cyan',
  secondary: 'magenta',
  success: 'green',
  error: 'red',
  warning: 'yellow',
  info: 'blue',
  text: 'white',
  dimText: 'gray',
  border: 'cyan',
  background: 'black',
};

export const LIGHT_THEME: Theme = {
  primary: 'blue',
  secondary: 'magenta',
  success: 'green',
  error: 'red',
  warning: 'yellow',
  info: 'cyan',
  text: 'black',
  dimText: 'gray',
  border: 'blue',
  background: 'white',
};

let currentTheme: Theme = DARK_THEME;

export function setTheme(theme: 'dark' | 'light'): void {
  currentTheme = theme === 'light' ? LIGHT_THEME : DARK_THEME;
}

export function getTheme(): Theme {
  return currentTheme;
}

export function getThemeColor(key: keyof Theme): string {
  return currentTheme[key];
}
