// Website version: Tesseract reads the photo inside the browser. Free; the
// first scan downloads its English reading data (a few MB), later scans reuse
// it. The phone version is label-ocr.ts.

export const canReadLabels = true;

/** The text in a photo, one entry per line. */
export async function readLabelText(uri: string): Promise<string[]> {
  // Loaded on first use so the website doesn't carry it until someone scans.
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const { data } = await worker.recognize(uri);
    return data.text.split('\n');
  } finally {
    await worker.terminate();
  }
}
