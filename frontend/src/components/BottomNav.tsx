'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Home, Radio, ShoppingBag, Trophy } from 'lucide-react';
import { useIsApp } from '@/hooks/useIsApp';

const navItems = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/tournaments', label: 'Tournaments', icon: Trophy },
  { href: '/esports', label: 'Esports', icon: Radio },
  { href: '/stats', label: 'Stats', icon: BarChart3 },
  { href: '/shop', label: 'Shop', icon: ShoppingBag },
];

export default function BottomNav() {
  const pathname = usePathname();
  const isApp = useIsApp();

  const homeHref = isApp ? '/arena' : '/';

  const isActive = (href: string) => {
    if (href === '/' || href === '/arena') return pathname === '/' || pathname === '/arena';
    return pathname === href || pathname.startsWith(href + '/');
  };

  return (
    <nav
      data-app-bottom-nav="true"
      className="site-bottom-nav fixed bottom-0 left-0 right-0 z-50 md:hidden border-t border-white/10 bg-[#0d0d13]/95 backdrop-blur-xl safe-bottom"
    >
      <div className="flex items-center justify-around h-14 max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          const targetHref = item.href === '/' ? homeHref : item.href;
          return (
            <Link
              key={item.href}
              href={targetHref}
              prefetch={true}
              onClick={() => {
                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                if (document.documentElement) document.documentElement.scrollTop = 0;
                if (document.body) document.body.scrollTop = 0;
              }}
              className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-lg transition-colors ${
                active ? 'text-fire-400' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'drop-shadow-[0_0_6px_rgba(249,115,22,0.4)]' : ''}`} />
              <span className="text-[10px] font-medium">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
