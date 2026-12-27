'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

interface BackButtonProps {
  href?: string;
  label?: string;
  useHistoryBack?: boolean;
}

export default function BackButton({ href, label = 'Back', useHistoryBack = false }: BackButtonProps) {
  const router = useRouter();
  const target = href || '/';

  if (useHistoryBack) {
    const handleBack = () => {
      if (typeof window !== 'undefined' && window.history.length > 1) {
        router.back();
      } else {
        router.push(target);
      }
    };

    return (
      <button
        type="button"
        onClick={handleBack}
        className="inline-flex items-center gap-2 text-zinc-400 hover:text-white text-sm mb-3 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> {label}
      </button>
    );
  }

  return (
    <Link href={target} className="inline-flex items-center gap-2 text-zinc-400 hover:text-white text-sm mb-3 transition-colors">
      <ArrowLeft className="w-4 h-4" /> {label}
    </Link>
  );
}
