import logoSrc from '../../assets/logo-easycare.png';

interface LogoProps {
  className?: string;
  variant?: 'full' | 'mark';
}

export function Logo({ className = 'h-10', variant = 'full' }: LogoProps) {
  if (variant === 'mark') {
    return (
      <span
        role="img"
        aria-label="EasyCARe"
        className={`inline-block aspect-square rounded-lg ${className}`}
        style={{
          backgroundImage: `url(${logoSrc})`,
          backgroundSize: '160% auto',
          backgroundPosition: 'top center',
          backgroundRepeat: 'no-repeat',
        }}
      />
    );
  }

  return <img src={logoSrc} alt="EasyCARe" className={`w-auto object-contain ${className}`} />;
}
