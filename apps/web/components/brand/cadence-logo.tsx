/** The Cadence mark: one rounded square per life area. */
export function CadenceLogo({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="9" height="9" rx="3" fill="#3B82F6" />
      <rect x="13" y="2" width="9" height="9" rx="3" fill="#10B981" />
      <rect x="2" y="13" width="9" height="9" rx="3" fill="#F59E0B" />
      <rect x="13" y="13" width="9" height="9" rx="3" fill="#8B5CF6" />
    </svg>
  );
}
