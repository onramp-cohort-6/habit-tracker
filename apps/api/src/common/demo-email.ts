// Reserved domains (RFC 2606). Nobody can own a real inbox on them.
const DEMO_EMAIL_SUFFIXES = [
  '@example.com',
  '.example.com',
  '@bootcamp-starter.local',
] as const;

export { DEMO_EMAIL_SUFFIXES };

export const isDemoEmail = (email: string): boolean =>
  DEMO_EMAIL_SUFFIXES.some((suffix) => email.toLowerCase().endsWith(suffix));

/** Any address that can never have a real inbox, including test domains. */
export const isUndeliverableEmail = (email: string): boolean =>
  isDemoEmail(email) || /\.(test|local|invalid)$/i.test(email);
