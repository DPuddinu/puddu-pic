'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { LazyMotion, domAnimation, m } from 'motion/react';
import { ChevronDown } from 'lucide-react';

const PANEL_EASE = [0.32, 0.72, 0, 1] as const;

interface CollapsibleEditorPanelProps {
  readonly children: ReactNode;
}

export function CollapsibleEditorPanel({ children }: CollapsibleEditorPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentHeight, setContentHeight] = useState(0);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const update = () => {
      setContentHeight(el.getBoundingClientRect().height);
    };
    update();

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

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
          animate={{
            height: collapsed ? 0 : contentHeight,
            opacity: collapsed ? 0 : 1,
          }}
          transition={{
            height: { type: 'spring', bounce: 0, duration: 0.4 },
            opacity: collapsed
              ? { duration: 0.15, ease: PANEL_EASE }
              : { duration: 0.25, delay: 0.05, ease: PANEL_EASE },
          }}
          className='overflow-hidden'
        >
          <div ref={contentRef} className='max-h-[42vh] overflow-y-auto p-4 pt-0'>
            {children}
          </div>
        </m.div>
      </aside>
    </LazyMotion>
  );
}
