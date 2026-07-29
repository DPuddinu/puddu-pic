'use client';

import { useState, type ReactNode } from 'react';
import { LazyMotion, domAnimation, m } from 'motion/react';
import { ChevronDown } from 'lucide-react';

const PANEL_EASE = [0.32, 0.72, 0, 1] as const;

const panelContentVariants = {
  expanded: {
    height: 'auto' as const,
    opacity: 1,
    transition: {
      height: { type: 'spring' as const, bounce: 0, duration: 0.4 },
      opacity: { duration: 0.25, delay: 0.05, ease: PANEL_EASE },
    },
  },
  collapsed: {
    height: 0,
    opacity: 0,
    transition: {
      height: { type: 'spring' as const, bounce: 0, duration: 0.35 },
      opacity: { duration: 0.15, ease: PANEL_EASE },
    },
  },
};

interface CollapsibleEditorPanelProps {
  readonly children: ReactNode;
}

export function CollapsibleEditorPanel({ children }: CollapsibleEditorPanelProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <LazyMotion features={domAnimation}>
      <aside className='flex shrink-0 flex-col border-t border-border bg-background'>
        <button
          type='button'
          className='flex w-full cursor-pointer items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-muted-foreground'
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand editor panel' : 'Collapse editor panel'}
        >
          <m.span
            animate={{ rotate: collapsed ? 180 : 0 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.35 }}
            className='inline-flex'
          >
            <ChevronDown className='size-3.5' />
          </m.span>
        </button>
        <m.div
          initial={false}
          animate={collapsed ? 'collapsed' : 'expanded'}
          variants={panelContentVariants}
          className='overflow-hidden'
        >
          <div className='max-h-[42vh] overflow-y-auto p-4 pt-0'>{children}</div>
        </m.div>
      </aside>
    </LazyMotion>
  );
}
