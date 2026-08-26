export function lockBodyScroll(scrollY: number): () => void {
  const body = document.body;
  const previousOverflow = body.style.overflow;
  const previousPosition = body.style.position;
  const previousTop = body.style.top;
  const previousLeft = body.style.left;
  const previousRight = body.style.right;
  const previousWidth = body.style.width;
  const previousPaddingRight = body.style.paddingRight;
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

  body.style.position = 'fixed';
  body.style.top = `-${scrollY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';
  body.style.overflow = 'hidden';
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${scrollbarWidth}px`;
  }

  return () => {
    body.style.overflow = previousOverflow;
    body.style.position = previousPosition;
    body.style.top = previousTop;
    body.style.left = previousLeft;
    body.style.right = previousRight;
    body.style.width = previousWidth;
    body.style.paddingRight = previousPaddingRight;
    window.scrollTo({ top: scrollY, left: 0, behavior: 'instant' });
  };
}
