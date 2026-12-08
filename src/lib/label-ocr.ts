import { extractTextFromImage, isSupported } from 'expo-text-extractor';

// Phone version: Google ML Kit reads the photo on the device. Free, works
// offline, nothing is uploaded. The web version is label-ocr.web.ts.

export const canReadLabels = isSupported;

/** The text in a photo, as the lines or blocks ML Kit found. */
export function readLabelText(uri: string): Promise<string[]> {
  return extractTextFromImage(uri);
}
