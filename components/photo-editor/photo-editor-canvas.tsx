'use client';

import type { MutableRefObject, RefObject } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BrushToolState, RetouchToolState } from '@/hooks/use-photo-editor';
import { MaskPaintOverlay } from './mask-paint-overlay';
import { RetouchPaintOverlay } from './retouch-paint-overlay';

interface PhotoEditorCanvasProps {
  readonly loadState: 'loading' | 'ready' | 'error';
  readonly errorMessage: string | null;
  readonly mode: string;
  readonly activeMaskId: string | null;
  readonly maskOverlayVisible: boolean;
  readonly zoomEnabled: boolean;
  readonly aiMaskLoading: boolean;
  readonly brush: BrushToolState;
  readonly retouchTool: RetouchToolState;
  readonly paintOriginUv: { x: number; y: number } | null;
  readonly tipUv: { x: number; y: number } | null;
  readonly viewportRef: RefObject<HTMLDivElement | null>;
  readonly contentRef: RefObject<HTMLDivElement | null>;
  readonly previewCanvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly previewCanvas: HTMLCanvasElement | null;
  readonly onPreviewCanvasChange: (node: HTMLCanvasElement | null) => void;
  readonly onPaintOriginChange: (uv: { x: number; y: number } | null) => void;
  readonly onTipChange: (uv: { x: number; y: number } | null) => void;
  readonly onBeginStroke: (uvX: number, uvY: number) => void;
  readonly onStroke: (uvX: number, uvY: number) => void;
  readonly onBeginShapeMove: (originX: number, originY: number, tipX: number, tipY: number) => void;
  readonly onShapeMove: (originX: number, originY: number, tipX: number, tipY: number) => void;
  readonly onBeginFeatherAdjust: () => void;
  readonly onFeatherChange: (feather: number) => void;
  readonly onEndStroke: () => void;
  readonly onCancelStroke: () => void;
  readonly onSetRetouchSource: (uvX: number, uvY: number) => void;
  readonly onBeginRetouchStroke: (uvX: number, uvY: number) => void;
  readonly onRetouchStroke: (uvX: number, uvY: number) => void;
  readonly onEndRetouchStroke: () => void;
  readonly onCancelRetouchStroke: () => void;
}

export function PhotoEditorCanvas({
  loadState,
  errorMessage,
  mode,
  activeMaskId,
  maskOverlayVisible,
  zoomEnabled,
  aiMaskLoading,
  brush,
  retouchTool,
  paintOriginUv,
  tipUv,
  viewportRef,
  contentRef,
  previewCanvasRef,
  previewCanvas,
  onPreviewCanvasChange,
  onPaintOriginChange,
  onTipChange,
  onBeginStroke,
  onStroke,
  onBeginShapeMove,
  onShapeMove,
  onBeginFeatherAdjust,
  onFeatherChange,
  onEndStroke,
  onCancelStroke,
  onSetRetouchSource,
  onBeginRetouchStroke,
  onRetouchStroke,
  onEndRetouchStroke,
  onCancelRetouchStroke,
}: PhotoEditorCanvasProps) {
  return (
    <div
      ref={viewportRef}
      className={cn(
        'relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black',
        zoomEnabled && 'touch-none'
      )}
    >
      {loadState === 'loading' && (
        <div className='absolute inset-0 z-10 flex items-center justify-center p-4'>
          <div className='aspect-4/5 size-full max-h-full max-w-full rounded-lg skeleton' />
        </div>
      )}

      {loadState === 'error' && (
        <div className='absolute inset-0 z-10 flex items-center justify-center'>
          <div className='max-w-sm text-center text-sm text-white/80'>{errorMessage}</div>
        </div>
      )}

      <div ref={contentRef} className={cn('relative flex size-full items-center justify-center origin-center p-4', zoomEnabled && 'will-change-transform')}>
        <canvas
          ref={(node) => {
            previewCanvasRef.current = node;
            onPreviewCanvasChange(node);
          }}
          className={cn('max-h-full max-w-full', loadState !== 'ready' && 'hidden')}
        />
        <MaskPaintOverlay
          enabled={loadState === 'ready' && mode === 'masks' && activeMaskId !== null}
          showGuides={maskOverlayVisible}
          canvas={previewCanvas}
          brush={brush}
          paintOriginUv={paintOriginUv}
          tipUv={tipUv}
          onPaintOriginChange={onPaintOriginChange}
          onTipChange={onTipChange}
          onBeginStroke={onBeginStroke}
          onStroke={onStroke}
          onBeginShapeMove={onBeginShapeMove}
          onShapeMove={onShapeMove}
          onBeginFeatherAdjust={onBeginFeatherAdjust}
          onFeatherChange={onFeatherChange}
          onEndStroke={onEndStroke}
          onCancelStroke={onCancelStroke}
        />
        <RetouchPaintOverlay
          enabled={loadState === 'ready' && mode === 'effects' && retouchTool.workingWidth > 0}
          canvas={previewCanvas}
          tool={retouchTool}
          tipUv={tipUv}
          onTipChange={onTipChange}
          onSetSource={onSetRetouchSource}
          onBeginStroke={onBeginRetouchStroke}
          onStroke={onRetouchStroke}
          onEndStroke={onEndRetouchStroke}
          onCancelStroke={onCancelRetouchStroke}
        />
        {aiMaskLoading && loadState === 'ready' && (
          <div className='pointer-events-none absolute inset-0 z-30 flex items-center justify-center'>
            <Loader2 className='size-10 animate-spin text-white drop-shadow-md' aria-label='Running AI mask' />
          </div>
        )}
      </div>
    </div>
  );
}
