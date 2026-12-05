/** The mark used in the web chrome. Keep existing installed PWA icons intact. */
export default function FieldMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M14 2.5C5.6 2.5 2.5 8.4 2.5 14S5.6 25.5 14 25.5 25.5 19.6 25.5 14 22.4 2.5 14 2.5Z" stroke="currentColor" strokeWidth="1.4" />
      <path d="M15 7.7c-4.3-.7-7.2 2.3-7.2 6.5 0 3.8 3 6 6.4 5.9 3.8-.2 6.5-3.1 6.1-6.6-.3-2.7-2.6-4-5-3.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="14" cy="14" r="1.55" fill="currentColor" />
    </svg>
  );
}
