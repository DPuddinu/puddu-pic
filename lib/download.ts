export function triggerDownload(url: string, filename?: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  if (filename) {
    anchor.download = filename;
  }
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export async function downloadFilesSequentially(
  files: ReadonlyArray<{ url: string; filename: string }>,
  delayMs = 400
) {
  for (const [index, file] of files.entries()) {
    triggerDownload(file.url, file.filename);
    if (index < files.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
