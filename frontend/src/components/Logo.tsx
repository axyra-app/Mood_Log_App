import FieldMark from './FieldMark';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
}

const sizes = { sm: 22, md: 28, lg: 40, xl: 52 };
const copySizes = { sm: 'text-sm', md: 'text-base', lg: 'text-xl', xl: 'text-2xl' };

export default function Logo({ size = 'md', showText = true, className = '' }: LogoProps) {
  return (
    <div className={`flex shrink-0 items-center gap-2.5 text-[var(--book-accent)] ${className}`}>
      <FieldMark size={sizes[size]} />
      {showText && <span className={`logo-copy font-semibold leading-tight ${copySizes[size]}`}>Mood Log</span>}
    </div>
  );
}
