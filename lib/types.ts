export type Shape = { x: number; y: number; w: number; h: number; row: number; path: string; char: string; sure: boolean };
export type Sheet = { width: number; height: number; shapes: Shape[] };
export type FontItem = { char: string; shapes: number[] };

/** One letter on the sheet. Usually one shape, more after a join. */
export type Letter = {
  id: string;
  shapes: number[];
  /** The character it stands for. Empty until one is known. */
  char: string;
  /** False when the reader was guessing, until someone looks at it. */
  sure: boolean;
  skipped: boolean;
};

export type SavedFont = {
  id: string;
  name: string;
  created: number;
  spacing: number;
  font: Blob;
  photo: Blob;
  items: FontItem[];
};
