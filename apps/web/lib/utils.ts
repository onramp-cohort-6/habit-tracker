import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// The Cadence type scale from globals.css (--text-*). Without this,
// tailwind-merge reads e.g. `text-label-sm` as a colour and drops it when a
// `text-on-surface` follows.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        'display-md',
        'display-md-mobile',
        'headline-lg',
        'headline-md',
        'title-md',
        'body-md',
        'body-sm',
        'label-lg',
        'label-sm',
        'mono-md',
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
