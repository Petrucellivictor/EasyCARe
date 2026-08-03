import type { LucideIcon } from 'lucide-react';

interface FeatureCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
}

export function FeatureCard({ icon: Icon, title, description }: FeatureCardProps) {
  return (
    <div className="group rounded-2xl border border-border bg-surface p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
      <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary-light text-primary transition-colors duration-300 group-hover:bg-accent-light group-hover:text-accent">
        <Icon aria-hidden="true" className="h-6 w-6" />
      </div>
      <h3 className="text-h3 mb-2 text-text">{title}</h3>
      <p className="text-body text-text-muted">{description}</p>
    </div>
  );
}
